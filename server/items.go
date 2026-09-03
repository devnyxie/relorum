package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// maxGapSamples bounds the bank-linked live-average window (enrichItems) to
// the last 6 matched-transaction dates (5 gaps) - a real change in usage
// rate surfaces within a few transactions instead of being diluted by a
// year of history. Manually-logged consumable/durable items no longer use
// a multi-sample average at all - see recomputeStockStats, which only needs
// the most recent gap for its range recalibration.
const maxGapSamples = 6

// maxItemBankHistory caps how many matched bank transactions are returned
// as an item's history - mirrors the "don't need everything, just enough
// to show the story" framing used elsewhere in this app.
const maxItemBankHistory = 12

// maxBackupCount is a sanity cap on two-bin/kanban spare stock - nothing
// deeper than "don't let this drift into tracking a warehouse," enforced
// both when logging a new backup purchase and when directly correcting the
// count (see addBackupPurchase/setBackupCount).
const maxBackupCount = 10

// --- JSON response shape -----------------------------------------------
//
// Field names here are camelCase, not this codebase's usual snake_case
// (see server/bank.go), because they must match lib/jinsei.ts's Item type
// exactly - preserving that shape is what keeps ~13 existing frontend
// components (calendar views, dashboard, insights) working unchanged.

type itemHistoryEvent struct {
	ID    uuid.UUID `json:"id"`
	Date  string    `json:"date"`
	Kind  string    `json:"kind"`
	Price *float64  `json:"price,omitempty"`
	Notes *string   `json:"notes,omitempty"`
}

type item struct {
	ID              uuid.UUID          `json:"id"`
	Name            string             `json:"name"`
	Type            string             `json:"type"`
	Category        string             `json:"category"`
	AvgIntervalDays int                `json:"avgIntervalDays"`
	LastLogged      string             `json:"lastLogged"`
	PredictedNext   string             `json:"predictedNext"`
	// Only set for consumable/durable items with a real stored range - nil
	// for subscription/obligation (fixed cadence, no range at all) and for
	// bank-linked items with live-matched transactions (enrichItems has no
	// sane way to derive a min/max band from a single averaged number).
	// The frontend gates gauge rendering on presence of both fields, not on
	// item type, so this one rule covers every case with no type branching.
	IntervalMinDays *int               `json:"intervalMinDays,omitempty"`
	IntervalMaxDays *int               `json:"intervalMaxDays,omitempty"`
	// Number of spare units bought but not yet started - see POST
	// /items/:id/backup and recomputeStockStats. Always 0 for
	// subscription/obligation and for bank-linked items with live-matched
	// transactions.
	BackupCount     int                `json:"backupCount"`
	Notes           *string            `json:"notes,omitempty"`
	// A stable, explicitly-set price, separate from item_events' sparse
	// per-log prices - see 00020_item_price.sql. What monthlyEquivalent
	// (lib/jinsei.ts) reads for "Monthly recurring"; monthlySpendByType
	// ("Vs. last month") deliberately keeps reading real logged prices only.
	Price   *float64           `json:"price,omitempty"`
	History []itemHistoryEvent `json:"history"`
	// BankLinked/BankLinks are new (not in the original mock shape) - the
	// frontend uses BankLinked to disable manual logging and show a
	// "tracked from bank" indicator, and BankLinks to actually list/manage
	// the individual links. Purely additive; nothing existing reads them,
	// so this doesn't disturb the preserved-shape guarantee above.
	BankLinked bool           `json:"bankLinked"`
	BankLinks  []itemBankLink `json:"bankLinks"`
}

type itemBankLink struct {
	ID        uuid.UUID `json:"id"`
	Pattern   string    `json:"pattern"`
	CleanName *string   `json:"cleanName,omitempty"`
}

func eventKindForType(itemType string) string {
	switch itemType {
	case "subscription":
		return "renewal"
	case "durable":
		return "replacement"
	case "obligation":
		return "payment"
	default:
		return "purchase"
	}
}

// averageGapDays returns the average gap in days between consecutive dates
// in a newest-first slice, using at most maxGapSamples dates. With fewer
// than 2 dates there's no gap to measure yet, so the caller's existing
// interval is kept rather than computing a nonsensical 0.
func averageGapDays(datesDesc []time.Time, fallback int) int {
	if len(datesDesc) < 2 {
		return fallback
	}
	n := len(datesDesc)
	if n > maxGapSamples {
		n = maxGapSamples
	}
	total := 0
	for i := 0; i < n-1; i++ {
		total += int(datesDesc[i].Sub(datesDesc[i+1]).Hours() / 24)
	}
	avg := total / (n - 1)
	if avg < 1 {
		// Guards a same-day duplicate log collapsing the interval to 0,
		// which would otherwise make predictedNext == lastLogged forever.
		avg = 1
	}
	return avg
}

// startOfUTCDay truncates t to midnight UTC, matching how date-only columns
// (last_logged, predicted_next, occurred_at) are always stored - lets
// same-day comparisons work correctly instead of comparing against whatever
// time-of-day "now" happens to be.
func startOfUTCDay(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}

// countryTimezones maps a user's stored country (see users.country,
// Settings' Country select) to the IANA timezone used to compute "today"
// for fixed-cadence roll-forward decisions (see rollForward) - the
// server's own clock only knows the current instant, not which calendar
// day that is for a specific human, so this has to come from something the
// app actually knows about the user rather than the server's own UTC now.
// Deliberately just the countries already offered in the Settings country
// picker (see PROFILE_COUNTRIES in settings-app.tsx) - every one of them
// maps to exactly one timezone except "US", left unmapped on purpose since
// a single country code can't pick one of several US zones.
var countryTimezones = map[string]string{
	"GB": "Europe/London",
	"PL": "Europe/Warsaw",
	"AT": "Europe/Vienna",
	"CZ": "Europe/Prague",
	"SK": "Europe/Bratislava",
	"RO": "Europe/Bucharest",
	"HU": "Europe/Budapest",
	"HR": "Europe/Zagreb",
	"DK": "Europe/Copenhagen",
}

// userToday returns the start of "today" (as a UTC-midnight time.Time, the
// same shape every date-only column already uses) in the given user's own
// timezone, derived from their stored country. Falls back to the server's
// UTC day if the user has no country set, or it's not in countryTimezones
// (e.g. "US") - a documented, narrow gap, not a silent wrong answer.
func (a *App) userToday(userID uuid.UUID) time.Time {
	var country sql.NullString
	if err := a.DB.QueryRow(`SELECT country FROM users WHERE id=$1`, userID).Scan(&country); err != nil {
		return startOfUTCDay(time.Now().UTC())
	}
	if country.Valid {
		if tz, ok := countryTimezones[country.String]; ok {
			if loc, err := time.LoadLocation(tz); err == nil {
				now := time.Now().In(loc)
				return time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
			}
		}
	}
	return startOfUTCDay(time.Now().UTC())
}

// rollForward advances next by intervalDays (repeatedly, if several cycles
// have been missed) until it's on or after today - a fixed-cadence "next
// occurrence" date for subscription/obligation should never sit in the
// past, whether from a stale unlogged renewal or a past-dated anchor
// entered at creation.
func rollForward(next time.Time, intervalDays int, today time.Time) time.Time {
	for next.Before(today) {
		next = next.AddDate(0, 0, intervalDays)
	}
	return next
}

// uuidInClause builds a "$N,$N+1,..." placeholder list for an IN (...)
// clause plus its matching args, starting at startIdx. Used instead of a
// Postgres array parameter, which pgx's database/sql driver support for
// isn't relied on elsewhere in this codebase - individual scalar params
// are the already-established, verified-safe pattern here.
func uuidInClause(startIdx int, ids []uuid.UUID) (string, []any) {
	placeholders := make([]string, len(ids))
	args := make([]any, len(ids))
	for i, id := range ids {
		placeholders[i] = fmt.Sprintf("$%d", startIdx+i)
		args[i] = id
	}
	return strings.Join(placeholders, ","), args
}

func nullStringPtr(s sql.NullString) *string {
	if !s.Valid {
		return nil
	}
	return &s.String
}

func nullFloatPtr(f sql.NullFloat64) *float64 {
	if !f.Valid {
		return nil
	}
	return &f.Float64
}

func nullIntPtr(i sql.NullInt64) *int {
	if !i.Valid {
		return nil
	}
	v := int(i.Int64)
	return &v
}

// --- loading + bank-link enrichment --------------------------------------

type trackedItemRow struct {
	id              uuid.UUID
	name            string
	itemType        string
	category        string
	avgIntervalDays int
	intervalMinDays sql.NullInt64
	intervalMaxDays sql.NullInt64
	lastLogged      time.Time
	predictedNext   time.Time
	notes           sql.NullString
	price           sql.NullFloat64
}

type bankTxnForMatch struct {
	id           uuid.UUID
	bookingDate  sql.NullTime
	amount       float64
	counterparty string
	description  string
}

func matchBankTransactions(txns []bankTxnForMatch, patterns []string) []bankTxnForMatch {
	var matched []bankTxnForMatch
	for _, t := range txns {
		haystack := strings.ToUpper(t.counterparty + " " + t.description)
		for _, p := range patterns {
			if strings.Contains(haystack, p) {
				matched = append(matched, t)
				break // don't add the same transaction twice if 2+ patterns match it
			}
		}
	}
	return matched
}

// enrichItems turns raw tracked_items rows into the API response shape,
// computing avgIntervalDays/lastLogged/predictedNext/history from matched
// bank transactions for any item with bank links (see
// server/db/migrations/00008_tracked_items.sql), falling back to
// manually-logged item_events otherwise. Bank transactions are loaded once
// for the whole batch, not per item - mirrors categorize.go's own
// precedent that substring matching isn't indexable, so it's cheaper to
// load once and match in Go than to run N per-item SQL joins.
func (a *App) enrichItems(userID uuid.UUID, rows []trackedItemRow) ([]item, error) {
	if len(rows) == 0 {
		return []item{}, nil
	}

	itemIDs := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		itemIDs[i] = r.id
	}
	placeholders, idArgs := uuidInClause(1, itemIDs)

	linkRows, err := a.DB.Query(
		fmt.Sprintf(`SELECT item_id, id, pattern, clean_name FROM item_bank_links WHERE item_id IN (%s)`, placeholders),
		idArgs...,
	)
	if err != nil {
		return nil, err
	}
	linksByItem := map[uuid.UUID][]itemBankLink{}
	patternsByItem := map[uuid.UUID][]string{}
	for linkRows.Next() {
		var itemID uuid.UUID
		var link itemBankLink
		var cleanName sql.NullString
		if err := linkRows.Scan(&itemID, &link.ID, &link.Pattern, &cleanName); err != nil {
			continue
		}
		link.CleanName = nullStringPtr(cleanName)
		linksByItem[itemID] = append(linksByItem[itemID], link)
		patternsByItem[itemID] = append(patternsByItem[itemID], link.Pattern)
	}
	linkRows.Close()

	// created_at DESC is a tiebreaker, not the primary sort: several events
	// can legitimately share an occurred_at date (multiple logs the same
	// day), and without a secondary key their relative order is undefined -
	// this pins same-day entries to the order they were actually logged in.
	eventRows, err := a.DB.Query(
		fmt.Sprintf(`SELECT item_id, id, occurred_at, kind, price, notes, consumed_at FROM item_events WHERE item_id IN (%s) ORDER BY occurred_at DESC, created_at DESC`, placeholders),
		idArgs...,
	)
	if err != nil {
		return nil, err
	}
	eventsByItem := map[uuid.UUID][]itemHistoryEvent{}
	// backupCountByItem is the live "spares still in reserve" count - a
	// derived query result, not stored state: a 'backup' event counts until
	// it's marked consumed (see recomputeStockStats/setBackupCount), so
	// deleting or editing an event is automatically reflected here with no
	// special-casing needed anywhere else.
	backupCountByItem := map[uuid.UUID]int{}
	for eventRows.Next() {
		var itemID, eventID uuid.UUID
		var occurredAt time.Time
		var kind string
		var price sql.NullFloat64
		var notes sql.NullString
		var consumedAt sql.NullTime
		if err := eventRows.Scan(&itemID, &eventID, &occurredAt, &kind, &price, &notes, &consumedAt); err != nil {
			continue
		}
		occurredAt = occurredAt.UTC()
		he := itemHistoryEvent{ID: eventID, Date: occurredAt.Format("2006-01-02"), Kind: kind}
		if price.Valid {
			p := price.Float64
			he.Price = &p
		}
		he.Notes = nullStringPtr(notes)
		eventsByItem[itemID] = append(eventsByItem[itemID], he)
		if kind == "backup" && !consumedAt.Valid {
			backupCountByItem[itemID]++
		}
	}
	eventRows.Close()

	hasAnyLinks := false
	for _, links := range linksByItem {
		if len(links) > 0 {
			hasAnyLinks = true
			break
		}
	}

	var bankTxns []bankTxnForMatch
	if hasAnyLinks {
		txnRows, err := a.DB.Query(
			`SELECT t.id, t.booking_date, t.amount, COALESCE(t.counterparty_name,''), COALESCE(t.description,'')
			 FROM bank_transactions t
			 JOIN bank_accounts ba ON ba.id = t.account_id
			 JOIN bank_connections bc ON bc.id = ba.connection_id
			 WHERE bc.user_id = $1`,
			userID,
		)
		if err != nil {
			return nil, err
		}
		for txnRows.Next() {
			var t bankTxnForMatch
			if err := txnRows.Scan(&t.id, &t.bookingDate, &t.amount, &t.counterparty, &t.description); err != nil {
				continue
			}
			bankTxns = append(bankTxns, t)
		}
		txnRows.Close()
	}

	result := make([]item, 0, len(rows))
	for _, r := range rows {
		out := item{
			ID:       r.id,
			Name:     r.name,
			Type:     r.itemType,
			Category: r.category,
			Notes:    nullStringPtr(r.notes),
			Price:    nullFloatPtr(r.price),
		}

		patterns := patternsByItem[r.id]
		out.BankLinked = len(patterns) > 0
		out.BankLinks = linksByItem[r.id]
		if out.BankLinks == nil {
			out.BankLinks = []itemBankLink{}
		}

		if out.BankLinked {
			matched := matchBankTransactions(bankTxns, patterns)
			sort.Slice(matched, func(i, j int) bool {
				di, dj := matched[i].bookingDate, matched[j].bookingDate
				if !di.Valid {
					return false
				}
				if !dj.Valid {
					return true
				}
				return di.Time.After(dj.Time)
			})
			var dates []time.Time
			history := make([]itemHistoryEvent, 0, maxItemBankHistory)
			for _, t := range matched {
				if !t.bookingDate.Valid {
					continue
				}
				d := t.bookingDate.Time.UTC()
				dates = append(dates, d)
				if len(history) < maxItemBankHistory {
					amount := t.amount
					history = append(history, itemHistoryEvent{
						ID: t.id, Date: d.Format("2006-01-02"), Kind: "payment", Price: &amount,
					})
				}
			}
			if len(dates) > 0 {
				out.AvgIntervalDays = averageGapDays(dates, r.avgIntervalDays)
				out.LastLogged = dates[0].Format("2006-01-02")
				out.PredictedNext = dates[0].AddDate(0, 0, out.AvgIntervalDays).Format("2006-01-02")
				out.History = history
				result = append(result, out)
				continue
			}
			// Bank-linked but no matches yet - fall through to the item's
			// own stored seed values so predictedNext/lastLogged are never
			// left unset (the frontend type treats both as required).
		}

		out.AvgIntervalDays = r.avgIntervalDays
		out.IntervalMinDays = nullIntPtr(r.intervalMinDays)
		out.IntervalMaxDays = nullIntPtr(r.intervalMaxDays)
		out.BackupCount = backupCountByItem[r.id]
		out.LastLogged = r.lastLogged.Format("2006-01-02")
		out.PredictedNext = r.predictedNext.Format("2006-01-02")
		out.History = eventsByItem[r.id]
		if out.History == nil {
			out.History = []itemHistoryEvent{}
		}
		result = append(result, out)
	}

	return result, nil
}

func (a *App) loadItemsForUser(userID uuid.UUID) ([]item, error) {
	rows, err := a.DB.Query(
		`SELECT id, name, type, category, avg_interval_days, interval_min_days, interval_max_days, last_logged, predicted_next, notes, price
		 FROM tracked_items WHERE user_id=$1 ORDER BY created_at DESC`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var trackedRows []trackedItemRow
	for rows.Next() {
		var r trackedItemRow
		if err := rows.Scan(&r.id, &r.name, &r.itemType, &r.category, &r.avgIntervalDays, &r.intervalMinDays, &r.intervalMaxDays, &r.lastLogged, &r.predictedNext, &r.notes, &r.price); err != nil {
			continue
		}
		r.lastLogged = r.lastLogged.UTC()
		r.predictedNext = r.predictedNext.UTC()
		trackedRows = append(trackedRows, r)
	}
	return a.enrichItems(userID, trackedRows)
}

func (a *App) loadSingleItem(userID, itemID uuid.UUID) (*item, error) {
	var r trackedItemRow
	err := a.DB.QueryRow(
		`SELECT id, name, type, category, avg_interval_days, interval_min_days, interval_max_days, last_logged, predicted_next, notes, price
		 FROM tracked_items WHERE user_id=$1 AND id=$2`,
		userID, itemID,
	).Scan(&r.id, &r.name, &r.itemType, &r.category, &r.avgIntervalDays, &r.intervalMinDays, &r.intervalMaxDays, &r.lastLogged, &r.predictedNext, &r.notes, &r.price)
	if err != nil {
		return nil, err
	}
	r.lastLogged = r.lastLogged.UTC()
	r.predictedNext = r.predictedNext.UTC()
	items, err := a.enrichItems(userID, []trackedItemRow{r})
	if err != nil {
		return nil, err
	}
	if len(items) == 0 {
		return nil, sql.ErrNoRows
	}
	return &items[0], nil
}

// --- handlers -------------------------------------------------------------

// GET /items - wrapped in requireAuth (see main.go)
func (a *App) getItems(c *echo.Context) error {
	userID := userIDFromContext(c)
	items, err := a.loadItemsForUser(userID)
	if err != nil {
		log.Println("Error loading items:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, items)
}

type createItemRequest struct {
	Type            string   `json:"type"`
	Name            string   `json:"name"`
	Category        string   `json:"category"`
	Notes           string   `json:"notes"`
	AnchorDate      string   `json:"anchorDate"`
	IntervalDays    *int     `json:"intervalDays"`
	IntervalMinDays *int     `json:"intervalMinDays"`
	IntervalMaxDays *int     `json:"intervalMaxDays"`
	Price           *float64 `json:"price"`
}

// POST /items - wrapped in requireAuth. Recurrence differs genuinely by
// type: consumable/durable take a min/max day range - a "stock depletion"
// estimate learned/recalibrated over time from logged history (see
// recomputeStockStats), never a single fixed number; subscription/
// obligation take an explicit intervalDays computed client-side from
// whatever cadence preset the user picked (weekly/monthly/yearly/custom) -
// keeping that preset-to-days mapping in one place (the frontend, where the
// options are defined) instead of duplicating it here.
func (a *App) createItem(c *echo.Context) error {
	userID := userIDFromContext(c)

	var req createItemRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}

	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" || req.Category == "" || req.AnchorDate == "" {
		return c.JSON(400, "name, category and anchorDate are required")
	}
	anchorDate, err := time.Parse("2006-01-02", req.AnchorDate)
	if err != nil {
		return c.JSON(400, "anchorDate must be YYYY-MM-DD")
	}

	var avgIntervalDays int
	var intervalMinDays, intervalMaxDays *int
	switch req.Type {
	case "consumable", "durable":
		if req.IntervalMinDays == nil || *req.IntervalMinDays <= 0 {
			return c.JSON(400, "intervalMinDays is required for "+req.Type+"s")
		}
		if req.IntervalMaxDays == nil || *req.IntervalMaxDays < *req.IntervalMinDays {
			return c.JSON(400, "intervalMaxDays must be set and >= intervalMinDays")
		}
		intervalMinDays = req.IntervalMinDays
		intervalMaxDays = req.IntervalMaxDays
		avgIntervalDays = (*intervalMinDays + *intervalMaxDays) / 2
	case "subscription":
		if req.IntervalDays == nil || *req.IntervalDays <= 0 {
			return c.JSON(400, "intervalDays is required for subscriptions")
		}
		if req.Price == nil {
			return c.JSON(400, "price is required for subscriptions")
		}
		avgIntervalDays = *req.IntervalDays
	case "obligation":
		if req.IntervalDays == nil || *req.IntervalDays <= 0 {
			return c.JSON(400, "intervalDays is required for obligations")
		}
		if req.Price == nil {
			return c.JSON(400, "price is required for obligations")
		}
		avgIntervalDays = *req.IntervalDays
	default:
		return c.JSON(400, "invalid item type")
	}
	// The anchor date's meaning depends on the type and, for subscription/
	// obligation, on whether it's in the past - see the label switch in
	// add-item-modal.tsx. For consumable ("First logged")/durable ("Last
	// replaced") it's always a real past event, so it seeds last_logged and
	// a real item_events row, and predictedNext is anchor+intervalMaxDays
	// (the "should really have refilled/replaced by" end of the stock
	// gauge's range, not the averaged midpoint).
	//
	// For subscription ("Next renewal")/obligation ("Due date"): a
	// today-or-future anchor is genuinely forward-looking - nothing has
	// happened yet, so the anchor becomes predictedNext directly and no
	// event is fabricated (last_logged still gets a value, one interval
	// before the anchor, purely to keep the last_logged+avgIntervalDays ==
	// predicted_next invariant logItemEvent relies on - never shown as a
	// real log until one exists, see the hasHistory guards in
	// items-view.tsx/detail-panel.tsx). A *past* anchor, though, means the
	// user is describing something that already happened (most people add
	// an existing subscription by its last payment, not by pre-computing
	// its exact next renewal date) - so it's treated the same as
	// consumable/durable's anchor: seeds a real item_events row, and
	// predictedNext is rolled forward from anchor+avgIntervalDays (further
	// than one interval if several cycles have been missed) rather than
	// staying stuck on an already-expired date.
	isStockType := req.Type == "consumable" || req.Type == "durable"
	today := a.userToday(userID)
	forwardLooking := !isStockType && !anchorDate.Before(today)

	var lastLogged, predictedNext time.Time
	if isStockType {
		lastLogged = anchorDate
		predictedNext = anchorDate.AddDate(0, 0, *intervalMaxDays)
	} else if forwardLooking {
		predictedNext = anchorDate
		lastLogged = anchorDate.AddDate(0, 0, -avgIntervalDays)
	} else {
		// subscription/obligation with a past anchor.
		lastLogged = anchorDate
		predictedNext = rollForward(anchorDate.AddDate(0, 0, avgIntervalDays), avgIntervalDays, today)
	}

	itemID, err := uuid.NewRandom()
	if err != nil {
		return c.JSON(500, "failed to generate UUID")
	}

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	trimmedNotes := strings.TrimSpace(req.Notes)
	notes := sql.NullString{String: trimmedNotes, Valid: trimmedNotes != ""}
	_, err = tx.Exec(
		`INSERT INTO tracked_items (id, user_id, name, type, category, avg_interval_days, interval_min_days, interval_max_days, last_logged, predicted_next, notes, price, created_at)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
		itemID, userID, req.Name, req.Type, req.Category, avgIntervalDays, intervalMinDays, intervalMaxDays, lastLogged, predictedNext, notes, req.Price, time.Now().UTC(),
	)
	if err != nil {
		log.Println("Error creating item:", err)
		return c.JSON(500, "internal server error")
	}
	if !forwardLooking {
		eventID, err := uuid.NewRandom()
		if err != nil {
			return c.JSON(500, "failed to generate UUID")
		}
		_, err = tx.Exec(
			`INSERT INTO item_events (id, item_id, occurred_at, kind, price, created_at) VALUES ($1,$2,$3,$4,$5,$6)`,
			eventID, itemID, anchorDate, eventKindForType(req.Type), req.Price, time.Now().UTC(),
		)
		if err != nil {
			log.Println("Error creating seed item event:", err)
			return c.JSON(500, "internal server error")
		}
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing item creation:", err)
		return c.JSON(500, "internal server error")
	}

	created, err := a.loadSingleItem(userID, itemID)
	if err != nil {
		log.Println("Error loading created item:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, created)
}

type logItemEventRequest struct {
	OccurredAt string   `json:"occurredAt"`
	Price      *float64 `json:"price"`
	Notes      string   `json:"notes"`
}

// POST /items/:id/log - wrapped in requireAuth
func (a *App) logItemEvent(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}

	var req logItemEventRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}

	occurredAt := time.Now().UTC()
	if req.OccurredAt != "" {
		occurredAt, err = time.Parse("2006-01-02", req.OccurredAt)
		if err != nil {
			return c.JSON(400, "occurredAt must be YYYY-MM-DD")
		}
	}

	var itemType string
	var avgIntervalDays, intervalMinDays, intervalMaxDays int
	err = a.DB.QueryRow(
		`SELECT type, avg_interval_days, COALESCE(interval_min_days, avg_interval_days), COALESCE(interval_max_days, avg_interval_days)
		 FROM tracked_items WHERE id=$1 AND user_id=$2`,
		itemID, userID,
	).Scan(&itemType, &avgIntervalDays, &intervalMinDays, &intervalMaxDays)
	if err == sql.ErrNoRows {
		return c.JSON(404, "item not found")
	}
	if err != nil {
		log.Println("Error loading item to log:", err)
		return c.JSON(500, "internal server error")
	}

	var linkCount int
	if err := a.DB.QueryRow(`SELECT count(*) FROM item_bank_links WHERE item_id=$1`, itemID).Scan(&linkCount); err != nil {
		log.Println("Error checking item bank links:", err)
		return c.JSON(500, "internal server error")
	}
	if linkCount > 0 {
		return c.JSON(409, "this item is tracked automatically from linked bank payments")
	}

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	eventID, err := uuid.NewRandom()
	if err != nil {
		return c.JSON(500, "failed to generate UUID")
	}
	trimmedNotes := strings.TrimSpace(req.Notes)
	eventNotes := sql.NullString{String: trimmedNotes, Valid: trimmedNotes != ""}
	_, err = tx.Exec(
		`INSERT INTO item_events (id, item_id, occurred_at, kind, price, notes, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		eventID, itemID, occurredAt, eventKindForType(itemType), req.Price, eventNotes, time.Now().UTC(),
	)
	if err != nil {
		log.Println("Error logging item event:", err)
		return c.JSON(500, "internal server error")
	}

	if itemType == "consumable" || itemType == "durable" {
		// consumeBackup=true: this is logItemEvent - a genuine new "Used"/
		// "Replaced" press, exactly the event that consumes a spare.
		if err := recomputeStockStats(tx, itemID, intervalMinDays, intervalMaxDays, true); err != nil {
			log.Println("Error recomputing stock stats:", err)
			return c.JSON(500, "internal server error")
		}
	} else {
		predictedNext := rollForward(occurredAt.AddDate(0, 0, avgIntervalDays), avgIntervalDays, a.userToday(userID))
		if _, err := tx.Exec(
			`UPDATE tracked_items SET last_logged=$1, predicted_next=$2 WHERE id=$3`,
			occurredAt, predictedNext, itemID,
		); err != nil {
			log.Println("Error advancing item interval:", err)
			return c.JSON(500, "internal server error")
		}
	}

	if err := tx.Commit(); err != nil {
		log.Println("Error committing item log:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := a.loadSingleItem(userID, itemID)
	if err != nil {
		log.Println("Error loading logged item:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}

// loadItemForEventEdit looks up the fields needed to validate and recompute
// stats for a history-event edit/delete, scoped to the caller's own item.
// Shared by updateItemEvent/deleteItemEvent since both need the same
// ownership + bank-link guard (item_events for a bank-linked item aren't
// real logs at all - see enrichItems - so there's nothing here to edit).
func (a *App) loadItemForEventEdit(userID, itemID uuid.UUID) (itemType string, avgIntervalDays, intervalMinDays, intervalMaxDays int, err error) {
	err = a.DB.QueryRow(
		`SELECT type, avg_interval_days, COALESCE(interval_min_days, avg_interval_days), COALESCE(interval_max_days, avg_interval_days)
		 FROM tracked_items WHERE id=$1 AND user_id=$2`,
		itemID, userID,
	).Scan(&itemType, &avgIntervalDays, &intervalMinDays, &intervalMaxDays)
	if err != nil {
		return "", 0, 0, 0, err
	}
	var linkCount int
	if err := a.DB.QueryRow(`SELECT count(*) FROM item_bank_links WHERE item_id=$1`, itemID).Scan(&linkCount); err != nil {
		return "", 0, 0, 0, err
	}
	if linkCount > 0 {
		return "", 0, 0, 0, errBankLinkedEvent
	}
	return itemType, avgIntervalDays, intervalMinDays, intervalMaxDays, nil
}

var errBankLinkedEvent = errors.New("item is tracked automatically from linked bank payments")

// recomputeNonConsumableStats re-derives last_logged/predicted_next from
// whatever item_events remain after an edit/delete, the same way
// logItemEvent's non-consumable branch does for a fresh insert - except
// here the just-touched event isn't necessarily the newest one, so
// last_logged has to be MAX(occurred_at) across all remaining events
// rather than the edited event's own date.
func recomputeNonConsumableStats(tx *sql.Tx, itemID uuid.UUID, avgIntervalDays int, today time.Time) error {
	var lastLogged sql.NullTime
	if err := tx.QueryRow(`SELECT MAX(occurred_at) FROM item_events WHERE item_id=$1`, itemID).Scan(&lastLogged); err != nil {
		return err
	}
	if !lastLogged.Valid {
		// Only reachable if deleteItemEvent's "last remaining event" guard
		// is ever bypassed - nothing to recompute from.
		return nil
	}
	predictedNext := rollForward(lastLogged.Time.AddDate(0, 0, avgIntervalDays), avgIntervalDays, today)
	_, err := tx.Exec(
		`UPDATE tracked_items SET last_logged=$1, predicted_next=$2 WHERE id=$3`,
		lastLogged.Time, predictedNext, itemID,
	)
	return err
}

type updateItemEventRequest struct {
	OccurredAt string   `json:"occurredAt"`
	Price      *float64 `json:"price"`
	Notes      string   `json:"notes"`
}

// PATCH /items/:id/history/:eventId - wrapped in requireAuth. Fixes a
// mis-priced/mis-dated log after the fact instead of forcing a full item
// delete - same field set logItemEvent accepts at creation time.
func (a *App) updateItemEvent(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}
	eventID, err := uuid.Parse(c.Param("eventId"))
	if err != nil {
		return c.JSON(400, "invalid event id")
	}

	var req updateItemEventRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	if req.OccurredAt == "" {
		return c.JSON(400, "occurredAt is required")
	}
	occurredAt, err := time.Parse("2006-01-02", req.OccurredAt)
	if err != nil {
		return c.JSON(400, "occurredAt must be YYYY-MM-DD")
	}

	itemType, avgIntervalDays, intervalMinDays, intervalMaxDays, err := a.loadItemForEventEdit(userID, itemID)
	if err == sql.ErrNoRows {
		return c.JSON(404, "item not found")
	}
	if err == errBankLinkedEvent {
		return c.JSON(409, err.Error())
	}
	if err != nil {
		log.Println("Error loading item to edit event:", err)
		return c.JSON(500, "internal server error")
	}

	trimmedNotes := strings.TrimSpace(req.Notes)
	notes := sql.NullString{String: trimmedNotes, Valid: trimmedNotes != ""}

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	res, err := tx.Exec(
		`UPDATE item_events SET occurred_at=$1, price=$2, notes=$3 WHERE id=$4 AND item_id=$5`,
		occurredAt, req.Price, notes, eventID, itemID,
	)
	if err != nil {
		log.Println("Error updating item event:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "history entry not found")
	}

	if itemType == "consumable" || itemType == "durable" {
		// consumeBackup=false: editing an existing entry's date/price/notes
		// isn't a new "Used"/"Replaced" press.
		if err := recomputeStockStats(tx, itemID, intervalMinDays, intervalMaxDays, false); err != nil {
			log.Println("Error recomputing stock stats:", err)
			return c.JSON(500, "internal server error")
		}
	} else {
		if err := recomputeNonConsumableStats(tx, itemID, avgIntervalDays, a.userToday(userID)); err != nil {
			log.Println("Error recomputing item stats:", err)
			return c.JSON(500, "internal server error")
		}
	}

	if err := tx.Commit(); err != nil {
		log.Println("Error committing item event update:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := a.loadSingleItem(userID, itemID)
	if err != nil {
		log.Println("Error loading item after event update:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}

// DELETE /items/:id/history/:eventId - wrapped in requireAuth. Refuses to
// delete an item's only remaining history entry rather than inventing a
// "no history" fallback for last_logged/predicted_next, which are NOT
// NULL - delete the whole item instead if that's really the goal.
func (a *App) deleteItemEvent(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}
	eventID, err := uuid.Parse(c.Param("eventId"))
	if err != nil {
		return c.JSON(400, "invalid event id")
	}

	itemType, avgIntervalDays, intervalMinDays, intervalMaxDays, err := a.loadItemForEventEdit(userID, itemID)
	if err == sql.ErrNoRows {
		return c.JSON(404, "item not found")
	}
	if err == errBankLinkedEvent {
		return c.JSON(409, err.Error())
	}
	if err != nil {
		log.Println("Error loading item to delete event:", err)
		return c.JSON(500, "internal server error")
	}

	var eventCount int
	if err := a.DB.QueryRow(`SELECT count(*) FROM item_events WHERE item_id=$1`, itemID).Scan(&eventCount); err != nil {
		log.Println("Error counting item events:", err)
		return c.JSON(500, "internal server error")
	}
	if eventCount <= 1 {
		return c.JSON(400, "can't delete an item's only history entry - delete the item instead")
	}

	// A 'backup' event is bookkeeping, not a real cycle - recomputeStockStats
	// already excludes it from the last-logged/recalibration query (see
	// there). But that means if every *non-backup* event got deleted, that
	// query would find nothing and simply leave last_logged/predicted_next
	// stale, pointing at a date nothing in history backs anymore. Block
	// deleting the last real log entry while backup rows exist, rather than
	// let the gauge silently orphan itself.
	if itemType == "consumable" || itemType == "durable" {
		var deletingKind string
		if err := a.DB.QueryRow(`SELECT kind FROM item_events WHERE id=$1 AND item_id=$2`, eventID, itemID).Scan(&deletingKind); err != nil {
			if err == sql.ErrNoRows {
				return c.JSON(404, "history entry not found")
			}
			log.Println("Error loading event to delete:", err)
			return c.JSON(500, "internal server error")
		}
		if deletingKind != "backup" {
			var nonBackupCount int
			if err := a.DB.QueryRow(
				`SELECT count(*) FROM item_events WHERE item_id=$1 AND kind != 'backup'`, itemID,
			).Scan(&nonBackupCount); err != nil {
				log.Println("Error counting non-backup events:", err)
				return c.JSON(500, "internal server error")
			}
			if nonBackupCount <= 1 {
				return c.JSON(400, "can't delete an item's last real log entry - it's what the stock estimate is based on")
			}
		}
	}

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	res, err := tx.Exec(`DELETE FROM item_events WHERE id=$1 AND item_id=$2`, eventID, itemID)
	if err != nil {
		log.Println("Error deleting item event:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "history entry not found")
	}

	if itemType == "consumable" || itemType == "durable" {
		// consumeBackup=false: deleting an existing entry isn't a new
		// "Used"/"Replaced" press either.
		if err := recomputeStockStats(tx, itemID, intervalMinDays, intervalMaxDays, false); err != nil {
			log.Println("Error recomputing stock stats:", err)
			return c.JSON(500, "internal server error")
		}
	} else {
		if err := recomputeNonConsumableStats(tx, itemID, avgIntervalDays, a.userToday(userID)); err != nil {
			log.Println("Error recomputing item stats:", err)
			return c.JSON(500, "internal server error")
		}
	}

	if err := tx.Commit(); err != nil {
		log.Println("Error committing item event deletion:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := a.loadSingleItem(userID, itemID)
	if err != nil {
		log.Println("Error loading item after event deletion:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}

// recomputeStockStats re-derives a consumable/durable item's stock range
// after a log/edit/delete of an item_events row. Unlike the old flat
// multi-sample average, this only needs the single most recent real gap:
// pressing the log action always resets the gauge to full immediately (that
// happens unconditionally below, via last_logged), and the range itself is
// recalibrated by blending the observed elapsed time into the *existing*
// range rather than overwriting it from scratch - one cycle nudges the
// estimate, it doesn't freeze on it or get diluted by old history.
// consumeBackup should be true only when this call represents a genuine new
// "Used"/"Replaced" press (logItemEvent) - editing or deleting an existing
// history row (updateItemEvent/deleteItemEvent) also calls this to recompute
// last_logged/the range, but isn't a new consumption event and must NOT
// also mark a backup consumed, or every unrelated history edit/delete would
// silently eat a spare.
func recomputeStockStats(tx *sql.Tx, itemID uuid.UUID, fallbackMinDays, fallbackMaxDays int, consumeBackup bool) error {
	// DISTINCT occurred_at, not one row per event: buying multiple packages
	// in one trip is legitimate multi-quantity stock (kept as separate
	// item_events rows, not deduped away), but it's still a single restock
	// *occasion* - counting it as a same-day data point would insert a
	// spurious 0-day gap into the recalibration.
	// kind != 'backup' - a backup purchase (POST /items/:id/backup) is
	// recorded here for spend history but must never be mistaken for a real
	// cycle event; it's excluded from the last-logged/recalibration signal.
	rows, err := tx.Query(
		`SELECT DISTINCT occurred_at FROM item_events WHERE item_id=$1 AND kind != 'backup' ORDER BY occurred_at DESC LIMIT 2`,
		itemID,
	)
	if err != nil {
		return err
	}
	defer rows.Close()
	var dates []time.Time
	for rows.Next() {
		var d time.Time
		if err := rows.Scan(&d); err != nil {
			continue
		}
		dates = append(dates, d.UTC())
	}
	if len(dates) == 0 {
		return nil
	}
	lastLogged := dates[0]

	minDays, maxDays := fallbackMinDays, fallbackMaxDays
	if len(dates) >= 2 {
		elapsed := int(dates[0].Sub(dates[1]).Hours() / 24)
		if elapsed < 1 {
			// Guards a stray same-day pair (shouldn't happen given the
			// DISTINCT above, but keeps this symmetric with averageGapDays'
			// own floor) from collapsing the range toward zero.
			elapsed = 1
		}
		oldCenter := (fallbackMinDays + fallbackMaxDays) / 2
		// Split the width asymmetrically (floor/remainder) rather than
		// dividing by 2 on both sides, so an odd-width range doesn't
		// silently shrink by a day on every recalibration.
		widthLow := (fallbackMaxDays - fallbackMinDays) / 2
		widthHigh := (fallbackMaxDays - fallbackMinDays) - widthLow
		newCenter := int(math.Round(0.7*float64(oldCenter) + 0.3*float64(elapsed)))
		minDays = newCenter - widthLow
		maxDays = newCenter + widthHigh
		if minDays < 1 {
			minDays = 1
			maxDays = minDays + widthLow + widthHigh
		}
	}

	avgIntervalDays := (minDays + maxDays) / 2
	predictedNext := lastLogged.AddDate(0, 0, maxDays)
	if _, err := tx.Exec(
		`UPDATE tracked_items SET avg_interval_days=$1, interval_min_days=$2, interval_max_days=$3, last_logged=$4, predicted_next=$5 WHERE id=$6`,
		avgIntervalDays, minDays, maxDays, lastLogged, predictedNext, itemID,
	); err != nil {
		return err
	}

	if consumeBackup {
		// Mark the oldest still-unconsumed backup as used - this is what a
		// real "Used"/"Replaced" press means when a spare exists. Stock
		// count is never a stored number (see enrichItems); it's just
		// COUNT(kind='backup' AND consumed_at IS NULL), so marking a row
		// consumed here is the entire mechanism, no counter to keep in
		// sync. created_at (not occurred_at) breaks ties, since occurred_at
		// is date-only and several backups could share a purchase date.
		if _, err := tx.Exec(
			`UPDATE item_events SET consumed_at=$1
			 WHERE id = (
			     SELECT id FROM item_events
			     WHERE item_id=$2 AND kind='backup' AND consumed_at IS NULL
			     ORDER BY created_at ASC LIMIT 1
			 )`,
			time.Now().UTC(), itemID,
		); err != nil {
			return err
		}
	}
	return nil
}

type updateItemRequest struct {
	Name            string   `json:"name"`
	Category        string   `json:"category"`
	Notes           string   `json:"notes"`
	IntervalDays    *int     `json:"intervalDays"`
	IntervalMinDays *int     `json:"intervalMinDays"`
	IntervalMaxDays *int     `json:"intervalMaxDays"`
	Price           *float64 `json:"price"`
}

// PATCH /items/:id - wrapped in requireAuth. Name/category/notes always
// editable. Recurrence editing differs by type, same split as createItem:
// subscription/obligation take intervalDays (rejected for consumable/
// durable, which use the min/max range fields instead - rejected for
// subscription/obligation in turn). type itself stays locked after
// creation - changing it would change how logging/prediction work
// entirely, a separate, bigger problem not being solved here.
//
// A manual min/max edit recomputes predictedNext immediately in this same
// call, not deferred to the next log - matching the existing unconditional
// recompute below for the intervalDays path.
//
// Price is a full overwrite, not a "nil = leave unchanged" field like
// IntervalDays - the edit form always shows and sends it, so nil genuinely
// means "cleared to no price," same required-for-subscription/obligation
// rule as createItem.
func (a *App) updateItem(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}

	var req updateItemRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" || req.Category == "" {
		return c.JSON(400, "name and category are required")
	}
	trimmedNotes := strings.TrimSpace(req.Notes)
	notes := sql.NullString{String: trimmedNotes, Valid: trimmedNotes != ""}

	var itemType string
	var lastLogged time.Time
	var avgIntervalDays, intervalMinDays, intervalMaxDays int
	err = a.DB.QueryRow(
		`SELECT type, last_logged, avg_interval_days, COALESCE(interval_min_days, avg_interval_days), COALESCE(interval_max_days, avg_interval_days)
		 FROM tracked_items WHERE id=$1 AND user_id=$2`,
		itemID, userID,
	).Scan(&itemType, &lastLogged, &avgIntervalDays, &intervalMinDays, &intervalMaxDays)
	if err == sql.ErrNoRows {
		return c.JSON(404, "item not found")
	}
	if err != nil {
		log.Println("Error loading item to update:", err)
		return c.JSON(500, "internal server error")
	}

	isStockType := itemType == "consumable" || itemType == "durable"

	if req.IntervalDays != nil {
		if isStockType {
			return c.JSON(400, itemType+" items use intervalMinDays/intervalMaxDays, not intervalDays")
		}
		if *req.IntervalDays <= 0 {
			return c.JSON(400, "intervalDays must be positive")
		}
		avgIntervalDays = *req.IntervalDays
	}
	if req.IntervalMinDays != nil || req.IntervalMaxDays != nil {
		if !isStockType {
			return c.JSON(400, "intervalMinDays/intervalMaxDays only apply to consumable/durable items")
		}
		if req.IntervalMinDays == nil || *req.IntervalMinDays <= 0 {
			return c.JSON(400, "intervalMinDays must be positive")
		}
		if req.IntervalMaxDays == nil || *req.IntervalMaxDays < *req.IntervalMinDays {
			return c.JSON(400, "intervalMaxDays must be set and >= intervalMinDays")
		}
		intervalMinDays = *req.IntervalMinDays
		intervalMaxDays = *req.IntervalMaxDays
		avgIntervalDays = (intervalMinDays + intervalMaxDays) / 2
	}
	if req.Price == nil && (itemType == "subscription" || itemType == "obligation") {
		return c.JSON(400, "price is required for subscriptions and obligations")
	}
	// Recomputed unconditionally, not just when the interval fields change -
	// a no-op when they don't, so no need to branch on whether they changed.
	// For consumable/durable predictedNext is anchored to the range's max
	// (the "should really have refilled/replaced by" date), matching
	// recomputeStockStats; for the fixed-cadence types it's the literal
	// interval, same as before.
	var predictedNext time.Time
	if isStockType {
		predictedNext = lastLogged.AddDate(0, 0, intervalMaxDays)
	} else {
		predictedNext = rollForward(lastLogged.AddDate(0, 0, avgIntervalDays), avgIntervalDays, a.userToday(userID))
	}

	var minDaysParam, maxDaysParam *int
	if isStockType {
		minDaysParam, maxDaysParam = &intervalMinDays, &intervalMaxDays
	}

	res, err := a.DB.Exec(
		`UPDATE tracked_items SET name=$1, category=$2, notes=$3, avg_interval_days=$4, interval_min_days=$5, interval_max_days=$6, predicted_next=$7, price=$8 WHERE id=$9 AND user_id=$10`,
		req.Name, req.Category, notes, avgIntervalDays, minDaysParam, maxDaysParam, predictedNext, req.Price, itemID, userID,
	)
	if err != nil {
		log.Println("Error updating item:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "item not found")
	}

	updated, err := a.loadSingleItem(userID, itemID)
	if err != nil {
		log.Println("Error loading updated item:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}

// extendIntervalIncrement widens a stock range's max bound by 20% of its
// current width, floored at 3 days - the "still have some left? we'll
// stretch the estimate" nudge, so a single overrun doesn't require an
// oddly small extension on a narrow range.
func extendIntervalIncrement(minDays, maxDays int) int {
	inc := int(math.Round(0.2 * float64(maxDays-minDays)))
	if inc < 3 {
		inc = 3
	}
	return inc
}

// POST /items/:id/extend - wrapped in requireAuth. Widens a consumable/
// durable's stock range when the estimate ran out before the real thing
// did ("used slower than expected") - a range correction, not a logged
// event, so unlike logItemEvent this inserts no item_events row and
// last_logged/interval_min_days are untouched; it never appears in
// History. No request body: there's nothing to configure per-call.
func (a *App) extendItemInterval(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}

	var itemType string
	var lastLogged time.Time
	var intervalMinDays, intervalMaxDays sql.NullInt64
	err = a.DB.QueryRow(
		`SELECT type, last_logged, interval_min_days, interval_max_days FROM tracked_items WHERE id=$1 AND user_id=$2`,
		itemID, userID,
	).Scan(&itemType, &lastLogged, &intervalMinDays, &intervalMaxDays)
	if err == sql.ErrNoRows {
		return c.JSON(404, "item not found")
	}
	if err != nil {
		log.Println("Error loading item to extend:", err)
		return c.JSON(500, "internal server error")
	}
	if itemType != "consumable" && itemType != "durable" {
		return c.JSON(400, "only consumable/durable items have a stock range to extend")
	}
	if !intervalMinDays.Valid || !intervalMaxDays.Valid {
		return c.JSON(400, "item has no stock range set yet")
	}

	var linkCount int
	if err := a.DB.QueryRow(`SELECT count(*) FROM item_bank_links WHERE item_id=$1`, itemID).Scan(&linkCount); err != nil {
		log.Println("Error checking item bank links:", err)
		return c.JSON(500, "internal server error")
	}
	if linkCount > 0 {
		return c.JSON(409, "this item is tracked automatically from linked bank payments")
	}

	minDays := int(intervalMinDays.Int64)
	newMaxDays := int(intervalMaxDays.Int64) + extendIntervalIncrement(minDays, int(intervalMaxDays.Int64))
	avgIntervalDays := (minDays + newMaxDays) / 2
	predictedNext := lastLogged.AddDate(0, 0, newMaxDays)

	res, err := a.DB.Exec(
		`UPDATE tracked_items SET avg_interval_days=$1, interval_max_days=$2, predicted_next=$3 WHERE id=$4 AND user_id=$5`,
		avgIntervalDays, newMaxDays, predictedNext, itemID, userID,
	)
	if err != nil {
		log.Println("Error extending item interval:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "item not found")
	}

	updated, err := a.loadSingleItem(userID, itemID)
	if err != nil {
		log.Println("Error loading extended item:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}

type addBackupRequest struct {
	OccurredAt string   `json:"occurredAt"`
	Price      *float64 `json:"price"`
	Notes      string   `json:"notes"`
	// How many units this purchase adds - defaults to 1. Bought 3 toothpastes
	// in one trip? One call with quantity=3, same as repeating the call 3
	// times (a click, effectively). Mirrors the existing "several item_events
	// rows for one multi-unit purchase occasion" convention used elsewhere
	// (see recomputeStockStats' DISTINCT-occurred_at comment).
	Quantity *int `json:"quantity"`
}

// POST /items/:id/backup - wrapped in requireAuth. Two-bin/kanban-style
// stock: records that spare unit(s) have been bought before the current one
// ran out, without touching the gauge at all. Each unit is a real
// item_events row (kind='backup', consumed_at initially null) so it shows
// up in History/spend totals; recomputeStockStats excludes that kind from
// its last-logged/recalibration query, and marks one such row consumed the
// next time "Used"/"Replaced" is pressed for real. The count itself is
// never stored - see enrichItems, which derives it as COUNT(kind='backup'
// AND consumed_at IS NULL) from the events it already loads.
func (a *App) addBackupPurchase(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}

	var req addBackupRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}

	occurredAt := time.Now().UTC()
	if req.OccurredAt != "" {
		occurredAt, err = time.Parse("2006-01-02", req.OccurredAt)
		if err != nil {
			return c.JSON(400, "occurredAt must be YYYY-MM-DD")
		}
	}

	quantity := 1
	if req.Quantity != nil {
		if *req.Quantity <= 0 {
			return c.JSON(400, "quantity must be positive")
		}
		quantity = *req.Quantity
	}

	var itemType string
	var intervalMinDays, intervalMaxDays sql.NullInt64
	err = a.DB.QueryRow(
		`SELECT type, interval_min_days, interval_max_days FROM tracked_items WHERE id=$1 AND user_id=$2`,
		itemID, userID,
	).Scan(&itemType, &intervalMinDays, &intervalMaxDays)
	if err == sql.ErrNoRows {
		return c.JSON(404, "item not found")
	}
	if err != nil {
		log.Println("Error loading item to add backup:", err)
		return c.JSON(500, "internal server error")
	}
	if itemType != "consumable" && itemType != "durable" {
		return c.JSON(400, "only consumable/durable items track backup stock")
	}
	if !intervalMinDays.Valid || !intervalMaxDays.Valid {
		return c.JSON(400, "item has no stock range set yet")
	}

	var currentBackupCount int
	if err := a.DB.QueryRow(
		`SELECT count(*) FROM item_events WHERE item_id=$1 AND kind='backup' AND consumed_at IS NULL`, itemID,
	).Scan(&currentBackupCount); err != nil {
		log.Println("Error counting existing backups:", err)
		return c.JSON(500, "internal server error")
	}
	if currentBackupCount+quantity > maxBackupCount {
		return c.JSON(400, fmt.Sprintf("backup count can't exceed %d", maxBackupCount))
	}

	var linkCount int
	if err := a.DB.QueryRow(`SELECT count(*) FROM item_bank_links WHERE item_id=$1`, itemID).Scan(&linkCount); err != nil {
		log.Println("Error checking item bank links:", err)
		return c.JSON(500, "internal server error")
	}
	if linkCount > 0 {
		return c.JSON(409, "this item is tracked automatically from linked bank payments")
	}

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	trimmedNotes := strings.TrimSpace(req.Notes)
	eventNotes := sql.NullString{String: trimmedNotes, Valid: trimmedNotes != ""}
	for i := 0; i < quantity; i++ {
		eventID, err := uuid.NewRandom()
		if err != nil {
			return c.JSON(500, "failed to generate UUID")
		}
		// The given price (if any) is attached to the first unit's row only,
		// not repeated across all of them - it's "what this purchase cost,"
		// not a per-unit price, so splitting or repeating it would
		// misrepresent spend totals.
		var price *float64
		if i == 0 {
			price = req.Price
		}
		if _, err := tx.Exec(
			`INSERT INTO item_events (id, item_id, occurred_at, kind, price, notes, created_at) VALUES ($1,$2,$3,'backup',$4,$5,$6)`,
			eventID, itemID, occurredAt, price, eventNotes, time.Now().UTC(),
		); err != nil {
			log.Println("Error logging backup purchase:", err)
			return c.JSON(500, "internal server error")
		}
	}

	if err := tx.Commit(); err != nil {
		log.Println("Error committing backup purchase:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := a.loadSingleItem(userID, itemID)
	if err != nil {
		log.Println("Error loading item after backup purchase:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}

type setBackupCountRequest struct {
	Count int `json:"count"`
}

// PATCH /items/:id/backup - wrapped in requireAuth. A direct correction to
// the unconsumed-backup count (fix an over-click, remove a spare that broke
// or was given away) - deliberately separate from addBackupPurchase. Since
// the count is derived (see enrichItems), "setting" it to a lower number
// means marking that many of the oldest still-unconsumed backup rows as
// consumed - their price/date stay in history, they just stop counting as
// "in reserve". You can't set it *higher* this way: manufacturing a spare
// without a real purchase would misrepresent spend history, so an increase
// is rejected - go through POST /items/:id/backup for that instead.
func (a *App) setBackupCount(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}

	var req setBackupCountRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	if req.Count < 0 || req.Count > maxBackupCount {
		return c.JSON(400, fmt.Sprintf("count must be between 0 and %d", maxBackupCount))
	}

	var itemType string
	var intervalMinDays, intervalMaxDays sql.NullInt64
	err = a.DB.QueryRow(
		`SELECT type, interval_min_days, interval_max_days FROM tracked_items WHERE id=$1 AND user_id=$2`,
		itemID, userID,
	).Scan(&itemType, &intervalMinDays, &intervalMaxDays)
	if err == sql.ErrNoRows {
		return c.JSON(404, "item not found")
	}
	if err != nil {
		log.Println("Error loading item to set backup count:", err)
		return c.JSON(500, "internal server error")
	}
	if itemType != "consumable" && itemType != "durable" {
		return c.JSON(400, "only consumable/durable items track backup stock")
	}
	if !intervalMinDays.Valid || !intervalMaxDays.Valid {
		return c.JSON(400, "item has no stock range set yet")
	}

	var linkCount int
	if err := a.DB.QueryRow(`SELECT count(*) FROM item_bank_links WHERE item_id=$1`, itemID).Scan(&linkCount); err != nil {
		log.Println("Error checking item bank links:", err)
		return c.JSON(500, "internal server error")
	}
	if linkCount > 0 {
		return c.JSON(409, "this item is tracked automatically from linked bank payments")
	}

	var currentBackupCount int
	if err := a.DB.QueryRow(
		`SELECT count(*) FROM item_events WHERE item_id=$1 AND kind='backup' AND consumed_at IS NULL`, itemID,
	).Scan(&currentBackupCount); err != nil {
		log.Println("Error counting existing backups:", err)
		return c.JSON(500, "internal server error")
	}
	if req.Count > currentBackupCount {
		return c.JSON(400, "count can't exceed the current number of unconsumed backups - log a real purchase instead")
	}

	toConsume := currentBackupCount - req.Count
	if toConsume > 0 {
		if _, err := a.DB.Exec(
			`UPDATE item_events SET consumed_at=$1
			 WHERE id IN (
			     SELECT id FROM item_events
			     WHERE item_id=$2 AND kind='backup' AND consumed_at IS NULL
			     ORDER BY created_at ASC LIMIT $3
			 )`,
			time.Now().UTC(), itemID, toConsume,
		); err != nil {
			log.Println("Error correcting backup count:", err)
			return c.JSON(500, "internal server error")
		}
	}

	updated, err := a.loadSingleItem(userID, itemID)
	if err != nil {
		log.Println("Error loading item after setting backup count:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}

// DELETE /items/:id - wrapped in requireAuth
func (a *App) deleteItem(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}
	res, err := a.DB.Exec(`DELETE FROM tracked_items WHERE id=$1 AND user_id=$2`, itemID, userID)
	if err != nil {
		log.Println("Error deleting item:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "item not found")
	}
	return c.JSON(200, map[string]string{"status": "deleted"})
}

type bankCounterparty struct {
	Pattern string `json:"pattern"`
	Name    string `json:"name"`
	Count   int    `json:"count"`
}

// GET /items/bank-counterparties - wrapped in requireAuth. Powers the
// link-picker UI in the item detail panel. Pattern is always the raw
// counterparty_name (what matchBankTransactions actually substring-matches
// against) even when Name is a nicer display value (a curated
// merchant_categories.clean_name, or a user's own manual title edit, see
// PATCH /bank/transactions/:id) - otherwise linking against a renamed
// display value would store a pattern that never matches the real
// transaction text again.
func (a *App) getBankCounterparties(c *echo.Context) error {
	userID := userIDFromContext(c)
	rows, err := a.DB.Query(
		`SELECT t.counterparty_name AS pattern,
		        COALESCE(NULLIF(MAX(t.clean_merchant_name), ''), t.counterparty_name) AS name,
		        count(*)
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND COALESCE(t.counterparty_name, '') <> ''
		 GROUP BY t.counterparty_name
		 ORDER BY max(t.booking_date) DESC NULLS LAST`,
		userID,
	)
	if err != nil {
		log.Println("Error querying bank counterparties:", err)
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()

	counterparties := []bankCounterparty{}
	for rows.Next() {
		var bc bankCounterparty
		if err := rows.Scan(&bc.Pattern, &bc.Name, &bc.Count); err != nil {
			continue
		}
		counterparties = append(counterparties, bc)
	}
	return c.JSON(200, counterparties)
}

type addBankLinkRequest struct {
	Pattern   string `json:"pattern"`
	CleanName string `json:"cleanName"`
}

// POST /items/:id/bank-links - wrapped in requireAuth
func (a *App) addBankLink(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}

	var owned bool
	if err := a.DB.QueryRow(`SELECT EXISTS(SELECT 1 FROM tracked_items WHERE id=$1 AND user_id=$2)`, itemID, userID).Scan(&owned); err != nil {
		log.Println("Error checking item ownership:", err)
		return c.JSON(500, "internal server error")
	}
	if !owned {
		return c.JSON(404, "item not found")
	}

	var req addBankLinkRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	pattern := strings.ToUpper(strings.TrimSpace(req.Pattern))
	if pattern == "" {
		return c.JSON(400, "pattern is required")
	}

	linkID, err := uuid.NewRandom()
	if err != nil {
		return c.JSON(500, "failed to generate UUID")
	}
	trimmedClean := strings.TrimSpace(req.CleanName)
	cleanName := sql.NullString{String: trimmedClean, Valid: trimmedClean != ""}
	_, err = a.DB.Exec(
		`INSERT INTO item_bank_links (id, item_id, pattern, clean_name, created_at) VALUES ($1,$2,$3,$4,$5)`,
		linkID, itemID, pattern, cleanName, time.Now().UTC(),
	)
	if err != nil {
		log.Println("Error creating bank link:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := a.loadSingleItem(userID, itemID)
	if err != nil {
		log.Println("Error loading item after link:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}

// DELETE /items/:id/bank-links/:linkId - wrapped in requireAuth
func (a *App) removeBankLink(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}
	linkID, err := uuid.Parse(c.Param("linkId"))
	if err != nil {
		return c.JSON(400, "invalid link id")
	}

	res, err := a.DB.Exec(
		`DELETE FROM item_bank_links WHERE id=$1 AND item_id IN (SELECT id FROM tracked_items WHERE id=$2 AND user_id=$3)`,
		linkID, itemID, userID,
	)
	if err != nil {
		log.Println("Error removing bank link:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "link not found")
	}

	updated, err := a.loadSingleItem(userID, itemID)
	if err != nil {
		log.Println("Error loading item after unlink:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}
