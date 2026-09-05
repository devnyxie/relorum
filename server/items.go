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

// maxStockCount is a sanity cap on real consumable/durable stock quantity -
// nothing deeper than "don't let this drift into tracking a warehouse,"
// enforced both when logging a new stock purchase and when directly
// correcting the count (see addStockPurchase/adjustStockCount). Raised from
// the old two-bin "spares in reserve" cap of 10 - this now counts total
// units possessed (e.g. a 24-pack), not just spares ahead of the current
// one.
const maxStockCount = 50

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
	ID              uuid.UUID `json:"id"`
	Name            string    `json:"name"`
	Type            string    `json:"type"`
	Category        string    `json:"category"`
	AvgIntervalDays int       `json:"avgIntervalDays"`
	LastLogged      string    `json:"lastLogged"`
	PredictedNext   string    `json:"predictedNext"`
	// Only set for consumable/durable items with a real stored range - nil
	// for subscription/obligation (fixed cadence, no range at all) and for
	// bank-linked items with live-matched transactions (enrichItems has no
	// sane way to derive a min/max band from a single averaged number).
	// The frontend gates gauge rendering on presence of both fields, not on
	// item type, so this one rule covers every case with no type branching.
	IntervalMinDays *int `json:"intervalMinDays,omitempty"`
	IntervalMaxDays *int `json:"intervalMaxDays,omitempty"`
	// Real current stock quantity, derived from item_events (see
	// enrichItems): count(kind='purchase') - count(the type's cycle kind) -
	// count('adjustment'), floored at 0. Always 0 for subscription/
	// obligation and for bank-linked items with live-matched transactions.
	StockCount int     `json:"stockCount"`
	Notes      *string `json:"notes,omitempty"`
	// A stable, explicitly-set price, separate from item_events' sparse
	// per-log prices - see 00004_tracked_items.sql. What monthlyEquivalent
	// (lib/jinsei.ts) reads for "Monthly recurring"; monthlySpendByType
	// ("Vs. last month") deliberately keeps reading real logged prices only.
	Price   *float64           `json:"price,omitempty"`
	History []itemHistoryEvent `json:"history"`
	// BankLinked/BankLink are new (not in the original mock shape) - the
	// frontend uses BankLinked to disable manual logging and show a
	// "tracked from bank" indicator, and BankLink to show/manage the one
	// linked payment_series (see docs/ideas/pattern-recognizer.md - an item
	// links to at most one series, not a list of free-text patterns).
	// Purely additive; nothing existing reads them, so this doesn't disturb
	// the preserved-shape guarantee above.
	BankLinked bool          `json:"bankLinked"`
	BankLink   *itemBankLink `json:"bankLink,omitempty"`
}

// itemBankLink describes the one payment_series an item is tracked from -
// display fields only (name/amount), not the matching identity itself
// (that's the series' fingerprint, never exposed to the frontend).
type itemBankLink struct {
	SeriesID     uuid.UUID `json:"seriesId"`
	DisplayName  string    `json:"displayName"`
	Currency     string    `json:"currency"`
	AmountMean   float64   `json:"amountMean"`
	AmountVaries bool      `json:"amountVaries"`
	// Unexported: the series' own cadence/recency, used only inside
	// enrichItems as the second tier of the avgIntervalDays/lastLogged
	// fallback below (fewer than 2 matched transactions yet). Never
	// serialized - the frontend has no use for the series' raw stats, only
	// the derived AvgIntervalDays/LastLogged on the item itself.
	avgIntervalDays sql.NullFloat64
	lastSeen        time.Time
}

func eventKindForType(itemType string) string {
	switch itemType {
	case "subscription":
		return "renewal"
	case "durable":
		return "replacement"
	case "obligation":
		return "payment"
	case "consumable":
		return "consumed"
	default:
		return "consumed"
	}
}

// averageGapDays returns the average gap in days between consecutive dates
// in a newest-first slice, using at most maxGapSamples dates. Callers must
// only call this with at least 2 dates - with fewer there's no gap to
// measure, and the fallback lives in the caller's own tiered logic now (see
// enrichItems), not baked in here.
func averageGapDays(datesDesc []time.Time) int {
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
// timezone, derived from their stored country (NOT NULL - see
// server/db/migrations/00001_users.sql). Falls back to the server's UTC
// day if the country isn't in countryTimezones (e.g. "US") - a documented,
// narrow gap, not a silent wrong answer.
func (a *App) userToday(userID uuid.UUID) time.Time {
	var country string
	if err := a.DB.QueryRow(`SELECT country FROM users WHERE id=$1`, userID).Scan(&country); err != nil {
		return startOfUTCDay(time.Now().UTC())
	}
	if tz, ok := countryTimezones[country]; ok {
		if loc, err := time.LoadLocation(tz); err == nil {
			now := time.Now().In(loc)
			return time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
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

// avgIntervalDays/lastLogged/predictedNext/price are nullable - see
// server/db/migrations/00004_tracked_items.sql. A bank-linked row (seriesID
// valid) always has them NULL: price is a plain nullable column with a
// CHECK enforcing it stays NULL while bank-linked, and the interval/date
// fields simply have no row in either subtype table at all, since
// enrichItems derives all four live from the linked series instead of
// trusting a stored value that could go stale or simply never get written
// by some write path (see the CLAUDE.md-documented history of bugs that
// came from exactly that). A non-bank-linked row always has them set, same
// guarantee, so the manual-item tail of enrichItems can unwrap them
// unconditionally.
// trackedItemRow is a tracked_items row left-joined against both of its
// possible 1:1 subtype tables (see server/db/migrations/00004_tracked_items.sql,
// the tracked_items_full view) - at
// most one side is ever populated for a given row: cadence* for a non-bank-
// linked subscription/obligation, stock* for a non-bank-linked consumable/
// durable, neither for a bank-linked row of any type (enrichItems derives
// its interval/dates live from the linked series instead).
type trackedItemRow struct {
	id       uuid.UUID
	name     string
	itemType string
	category string
	notes    sql.NullString
	price    sql.NullFloat64
	seriesID uuid.NullUUID

	cadenceIntervalDays  sql.NullInt64
	cadenceLastLogged    sql.NullTime
	cadencePredictedNext sql.NullTime

	stockMinDays       sql.NullInt64
	stockMaxDays       sql.NullInt64
	stockLastLogged    sql.NullTime
	stockPredictedNext sql.NullTime
}

// trackedItemColumns is the FROM/JOIN clause + column list shared by every
// query that loads a full tracked_items row - centralized so the two
// subtype joins are never accidentally added to one read path and
// forgotten in another.
const trackedItemColumns = `
	SELECT ti.id, ti.name, ti.type, ti.category, ti.notes, ti.price, ti.series_id,
	       ti.cadence_interval_days, ti.cadence_last_logged, ti.cadence_predicted_next,
	       ti.interval_min_days, ti.interval_max_days, ti.stock_last_logged, ti.stock_predicted_next
	FROM tracked_items_full ti`

func scanTrackedItemRow(scan func(dest ...any) error) (trackedItemRow, error) {
	var r trackedItemRow
	err := scan(
		&r.id, &r.name, &r.itemType, &r.category, &r.notes, &r.price, &r.seriesID,
		&r.cadenceIntervalDays, &r.cadenceLastLogged, &r.cadencePredictedNext,
		&r.stockMinDays, &r.stockMaxDays, &r.stockLastLogged, &r.stockPredictedNext,
	)
	return r, err
}

// seriesMatchedTxn is one bank_transactions row already known to belong to
// a given payment_series (via its series_id column, assigned once at sync
// time - see server/payment_series.go) - no substring matching needed
// here, unlike the old item_bank_links/matchBankTransactions approach this
// replaces.
type seriesMatchedTxn struct {
	id          uuid.UUID
	bookingDate sql.NullTime
	amount      float64
}

// enrichItems turns raw tracked_items rows into the API response shape,
// computing avgIntervalDays/lastLogged/predictedNext/history from an
// item's linked payment_series (see server/db/migrations/00004_tracked_items.sql)
// for any item with one, falling back to manually-logged item_events
// otherwise. Series transactions are loaded once for the whole batch via a
// single `series_id IN (...)` query, not per item.
func (a *App) enrichItems(userID uuid.UUID, rows []trackedItemRow) ([]item, error) {
	if len(rows) == 0 {
		return []item{}, nil
	}

	itemIDs := make([]uuid.UUID, len(rows))
	itemTypeByID := make(map[uuid.UUID]string, len(rows))
	for i, r := range rows {
		itemIDs[i] = r.id
		itemTypeByID[r.id] = r.itemType
	}
	placeholders, idArgs := uuidInClause(1, itemIDs)

	var seriesIDs []uuid.UUID
	for _, r := range rows {
		if r.seriesID.Valid {
			seriesIDs = append(seriesIDs, r.seriesID.UUID)
		}
	}

	linkInfoBySeries := map[uuid.UUID]itemBankLink{}
	txnsBySeries := map[uuid.UUID][]seriesMatchedTxn{}
	if len(seriesIDs) > 0 {
		seriesPlaceholders, seriesArgs := uuidInClause(1, seriesIDs)

		metaRows, err := a.DB.Query(
			fmt.Sprintf(
				`SELECT id, currency, amount_mean, amount_stddev, avg_interval_days, last_seen, resolved_name
				 FROM payment_series_resolved WHERE id IN (%s)`, seriesPlaceholders),
			seriesArgs...,
		)
		if err != nil {
			return nil, err
		}
		for metaRows.Next() {
			var link itemBankLink
			var amountStddev float64
			if err := metaRows.Scan(
				&link.SeriesID, &link.Currency, &link.AmountMean, &amountStddev,
				&link.avgIntervalDays, &link.lastSeen, &link.DisplayName,
			); err != nil {
				metaRows.Close()
				return nil, err
			}
			if link.AmountMean != 0 {
				link.AmountVaries = amountStddev/link.AmountMean > amountVariesThreshold
			}
			link.lastSeen = link.lastSeen.UTC()
			linkInfoBySeries[link.SeriesID] = link
		}
		metaRows.Close()

		txnRows, err := a.DB.Query(
			fmt.Sprintf(`SELECT id, series_id, booking_date, amount FROM bank_transactions WHERE series_id IN (%s)`, seriesPlaceholders),
			seriesArgs...,
		)
		if err != nil {
			return nil, err
		}
		for txnRows.Next() {
			var seriesID uuid.UUID
			var t seriesMatchedTxn
			if err := txnRows.Scan(&t.id, &seriesID, &t.bookingDate, &t.amount); err != nil {
				txnRows.Close()
				return nil, err
			}
			txnsBySeries[seriesID] = append(txnsBySeries[seriesID], t)
		}
		txnRows.Close()
	}

	// created_at DESC is a tiebreaker, not the primary sort: several events
	// can legitimately share an occurred_at date (multiple logs the same
	// day), and without a secondary key their relative order is undefined -
	// this pins same-day entries to the order they were actually logged in.
	eventRows, err := a.DB.Query(
		fmt.Sprintf(`SELECT item_id, id, occurred_at, kind, price, notes FROM item_events WHERE item_id IN (%s) ORDER BY occurred_at DESC, created_at DESC`, placeholders),
		idArgs...,
	)
	if err != nil {
		return nil, err
	}
	eventsByItem := map[uuid.UUID][]itemHistoryEvent{}
	// stockCountByItem is the live current-stock count - a derived query
	// result, not stored state (same principle as the old backup count):
	// count(kind='purchase') - count(the item's cycle kind, e.g. 'consumed'
	// for consumable) - count(kind='adjustment'), floored at 0 below. Any
	// edit/delete of an item_events row is automatically reflected here
	// with no special-casing needed anywhere else.
	purchaseCountByItem := map[uuid.UUID]int{}
	cycleCountByItem := map[uuid.UUID]int{}
	adjustmentCountByItem := map[uuid.UUID]int{}
	for eventRows.Next() {
		var itemID, eventID uuid.UUID
		var occurredAt time.Time
		var kind string
		var price sql.NullFloat64
		var notes sql.NullString
		if err := eventRows.Scan(&itemID, &eventID, &occurredAt, &kind, &price, &notes); err != nil {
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
		switch kind {
		case "purchase":
			purchaseCountByItem[itemID]++
		case "adjustment":
			adjustmentCountByItem[itemID]++
		case eventKindForType(itemTypeByID[itemID]):
			cycleCountByItem[itemID]++
		}
	}
	eventRows.Close()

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

		out.BankLinked = r.seriesID.Valid
		if r.seriesID.Valid {
			if link, ok := linkInfoBySeries[r.seriesID.UUID]; ok {
				linkCopy := link
				out.BankLink = &linkCopy
				// A bank-linked item's real price is the series' own live
				// amount_mean, not tracked_items.price - that column is
				// either a snapshot frozen at track-time (see /track) or,
				// for an item linked to a series after the fact (see
				// /link-series), never touched at all, so it can silently
				// diverge from what's actually being charged. Overriding
				// it here keeps Price consistent with AvgIntervalDays/
				// History below, which are already fully derived from live
				// data for bank-linked items rather than trusted from the
				// stored row.
				amountMean := link.AmountMean
				out.Price = &amountMean
			}

			matched := txnsBySeries[r.seriesID.UUID]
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
			// Three-tier derivation of AvgIntervalDays/LastLogged, all from
			// live series/transaction data - a bank-linked row's own stored
			// columns are always NULL (enforced by the DB CHECK) precisely so
			// there's nothing stale to fall back to here by accident.
			var lastLogged time.Time
			switch {
			case len(dates) >= 2:
				// Tier 1: enough real matched transactions to measure the
				// actual gap ourselves.
				out.AvgIntervalDays = averageGapDays(dates)
				lastLogged = dates[0]
			case linkInfoBySeries[r.seriesID.UUID].avgIntervalDays.Valid:
				// Tier 2: fewer than 2 matches on this item's history yet
				// (e.g. just linked), but the series itself already has
				// enough occurrences elsewhere to know its own cadence.
				out.AvgIntervalDays = int(math.Round(linkInfoBySeries[r.seriesID.UUID].avgIntervalDays.Float64))
				if len(dates) > 0 {
					lastLogged = dates[0]
				} else {
					lastLogged = linkInfoBySeries[r.seriesID.UUID].lastSeen
				}
			default:
				// Tier 3: brand-new series, no cadence signal anywhere yet -
				// same 30-day default /track used to seed manually before
				// this became fully derived.
				out.AvgIntervalDays = 30
				if len(dates) > 0 {
					lastLogged = dates[0]
				} else {
					lastLogged = linkInfoBySeries[r.seriesID.UUID].lastSeen
				}
			}
			if out.AvgIntervalDays < 1 {
				out.AvgIntervalDays = 1
			}
			out.LastLogged = lastLogged.Format("2006-01-02")
			// Unlike a raw AddDate, rollForward guarantees this is never in
			// the past - the exact guarantee every manual mutation path
			// already gets, which this branch used to skip (see the
			// "vanishes from the homepage" bug this fixes: upcoming() in
			// lib/jinsei.ts silently drops any item whose predictedNext has
			// already passed).
			out.PredictedNext = rollForward(
				lastLogged.AddDate(0, 0, out.AvgIntervalDays), out.AvgIntervalDays, a.userToday(userID),
			).Format("2006-01-02")
			out.History = history
			result = append(result, out)
			continue
		}

		// Non-bank-linked: exactly one of the two subtype joins has a row,
		// chosen by type (see 00004_tracked_items.sql) - never
		// both, never neither.
		if r.itemType == "consumable" || r.itemType == "durable" {
			minDays := int(r.stockMinDays.Int64)
			maxDays := int(r.stockMaxDays.Int64)
			out.AvgIntervalDays = (minDays + maxDays) / 2
			out.IntervalMinDays = &minDays
			out.IntervalMaxDays = &maxDays
			out.LastLogged = r.stockLastLogged.Time.UTC().Format("2006-01-02")
			out.PredictedNext = r.stockPredictedNext.Time.UTC().Format("2006-01-02")
		} else {
			out.AvgIntervalDays = int(r.cadenceIntervalDays.Int64)
			out.LastLogged = r.cadenceLastLogged.Time.UTC().Format("2006-01-02")
			out.PredictedNext = r.cadencePredictedNext.Time.UTC().Format("2006-01-02")
		}
		out.StockCount = purchaseCountByItem[r.id] - cycleCountByItem[r.id] - adjustmentCountByItem[r.id]
		if out.StockCount < 0 {
			out.StockCount = 0
		}
		out.History = eventsByItem[r.id]
		if out.History == nil {
			out.History = []itemHistoryEvent{}
		}
		result = append(result, out)
	}

	return result, nil
}

func (a *App) loadItemsForUser(userID uuid.UUID) ([]item, error) {
	rows, err := a.DB.Query(trackedItemColumns+` WHERE ti.user_id=$1 ORDER BY ti.created_at DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var trackedRows []trackedItemRow
	for rows.Next() {
		r, err := scanTrackedItemRow(rows.Scan)
		if err != nil {
			continue
		}
		trackedRows = append(trackedRows, r)
	}
	return a.enrichItems(userID, trackedRows)
}

func (a *App) loadSingleItem(userID, itemID uuid.UUID) (*item, error) {
	r, err := scanTrackedItemRow(
		a.DB.QueryRow(trackedItemColumns+` WHERE ti.user_id=$1 AND ti.id=$2`, userID, itemID).Scan,
	)
	if err != nil {
		return nil, err
	}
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
		`INSERT INTO tracked_items (id, user_id, name, type, category, notes, price, created_at)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
		itemID, userID, req.Name, req.Type, req.Category, notes, req.Price, time.Now().UTC(),
	)
	if err != nil {
		log.Println("Error creating item:", err)
		return c.JSON(500, "internal server error")
	}
	if isStockType {
		if _, err := tx.Exec(
			`INSERT INTO item_stock_profiles (item_id, interval_min_days, interval_max_days, last_logged, predicted_next) VALUES ($1,$2,$3,$4,$5)`,
			itemID, intervalMinDays, intervalMaxDays, lastLogged, predictedNext,
		); err != nil {
			log.Println("Error creating item stock profile:", err)
			return c.JSON(500, "internal server error")
		}
	} else {
		if _, err := tx.Exec(
			`INSERT INTO item_cadence_schedules (item_id, interval_days, last_logged, predicted_next) VALUES ($1,$2,$3,$4)`,
			itemID, avgIntervalDays, lastLogged, predictedNext,
		); err != nil {
			log.Println("Error creating item cadence schedule:", err)
			return c.JSON(500, "internal server error")
		}
	}
	if !forwardLooking {
		eventID, err := uuid.NewRandom()
		if err != nil {
			return c.JSON(500, "failed to generate UUID")
		}
		// Consumable's seed event is a 'purchase', not eventKindForType's
		// 'consumed' - the anchor date represents "1 unit on hand as of
		// here," so a freshly created consumable starts at stockCount=1
		// rather than 0/out-of-stock. Every other type's seed event is its
		// real cycle kind, unchanged.
		seedKind := eventKindForType(req.Type)
		if req.Type == "consumable" {
			seedKind = "purchase"
		}
		_, err = tx.Exec(
			`INSERT INTO item_events (id, item_id, occurred_at, kind, price, created_at) VALUES ($1,$2,$3,$4,$5,$6)`,
			eventID, itemID, anchorDate, seedKind, req.Price, time.Now().UTC(),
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
	var seriesID uuid.NullUUID
	// Left-joined against both subtype tables (see trackedItemColumns) since
	// the type isn't known until after the query - only one side is ever
	// populated for a given row, and only the fields matching this item's
	// own type get unwrapped below.
	var nullAvgIntervalDays sql.NullInt64
	var nullPredictedNext sql.NullTime
	var nullIntervalMinDays, nullIntervalMaxDays sql.NullInt64
	err = a.DB.QueryRow(
		`SELECT ti.type, ti.series_id, ti.cadence_interval_days, ti.cadence_predicted_next, ti.interval_min_days, ti.interval_max_days
		 FROM tracked_items_full ti
		 WHERE ti.id=$1 AND ti.user_id=$2`,
		itemID, userID,
	).Scan(&itemType, &seriesID, &nullAvgIntervalDays, &nullPredictedNext, &nullIntervalMinDays, &nullIntervalMaxDays)
	if err == sql.ErrNoRows {
		return c.JSON(404, "item not found")
	}
	if err != nil {
		log.Println("Error loading item to log:", err)
		return c.JSON(500, "internal server error")
	}

	if seriesID.Valid {
		return c.JSON(409, "this item is tracked automatically from linked bank payments")
	}
	avgIntervalDays := int(nullAvgIntervalDays.Int64)
	intervalMinDays := int(nullIntervalMinDays.Int64)
	intervalMaxDays := int(nullIntervalMaxDays.Int64)
	predictedNext := nullPredictedNext.Time

	// Subscriptions renew on a fixed schedule - only one renewal should ever
	// be logged per period. Once a renewal exists, block another until
	// predicted_next actually arrives; correcting a wrongly-dated renewal
	// goes through PATCH .../history/:eventId instead of a second log. The
	// eventCount==0 carve-out lets a brand-new subscription log its very
	// first renewal even though predicted_next is already set (see
	// createItem's forwardLooking branch).
	if itemType == "subscription" {
		var eventCount int
		if err := a.DB.QueryRow(`SELECT count(*) FROM item_events WHERE item_id=$1`, itemID).Scan(&eventCount); err != nil {
			log.Println("Error checking existing renewal count:", err)
			return c.JSON(500, "internal server error")
		}
		if eventCount > 0 && a.userToday(userID).Before(predictedNext) {
			return c.JSON(409, fmt.Sprintf("next renewal isn't due until %s - edit the last entry instead if it needs correcting", predictedNext.Format("Jan 2, 2006")))
		}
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
		if err := recomputeStockStats(tx, itemID, intervalMinDays, intervalMaxDays, eventKindForType(itemType)); err != nil {
			log.Println("Error recomputing stock stats:", err)
			return c.JSON(500, "internal server error")
		}
	} else {
		predictedNext := rollForward(occurredAt.AddDate(0, 0, avgIntervalDays), avgIntervalDays, a.userToday(userID))
		if _, err := tx.Exec(
			`UPDATE item_cadence_schedules SET last_logged=$1, predicted_next=$2 WHERE item_id=$3`,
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
	// Left-joined against both subtype tables (see trackedItemColumns) -
	// only one side is ever populated, chosen by type once seriesID.Valid
	// rules out a bank-linked row (neither side populated).
	var nullAvgIntervalDays, nullIntervalMinDays, nullIntervalMaxDays sql.NullInt64
	var seriesID uuid.NullUUID
	err = a.DB.QueryRow(
		`SELECT ti.type, ti.cadence_interval_days, ti.interval_min_days, ti.interval_max_days, ti.series_id
		 FROM tracked_items_full ti
		 WHERE ti.id=$1 AND ti.user_id=$2`,
		itemID, userID,
	).Scan(&itemType, &nullAvgIntervalDays, &nullIntervalMinDays, &nullIntervalMaxDays, &seriesID)
	if err != nil {
		return "", 0, 0, 0, err
	}
	if seriesID.Valid {
		return "", 0, 0, 0, errBankLinkedEvent
	}
	return itemType, int(nullAvgIntervalDays.Int64), int(nullIntervalMinDays.Int64), int(nullIntervalMaxDays.Int64), nil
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
		`UPDATE item_cadence_schedules SET last_logged=$1, predicted_next=$2 WHERE item_id=$3`,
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
		if err := recomputeStockStats(tx, itemID, intervalMinDays, intervalMaxDays, eventKindForType(itemType)); err != nil {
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

	// 'purchase'/'adjustment' events are bookkeeping, not a real cycle -
	// recomputeStockStats' recalibration query is scoped to just the type's
	// cycle kind (see there). But that means if every cycle-kind event got
	// deleted, that query would find nothing and simply leave
	// last_logged/predicted_next stale, pointing at a date nothing in
	// history backs anymore. Block deleting the last remaining cycle-kind
	// entry, rather than let that estimate silently orphan itself.
	if itemType == "consumable" || itemType == "durable" {
		cycleKind := eventKindForType(itemType)
		var deletingKind string
		if err := a.DB.QueryRow(`SELECT kind FROM item_events WHERE id=$1 AND item_id=$2`, eventID, itemID).Scan(&deletingKind); err != nil {
			if err == sql.ErrNoRows {
				return c.JSON(404, "history entry not found")
			}
			log.Println("Error loading event to delete:", err)
			return c.JSON(500, "internal server error")
		}
		if deletingKind == cycleKind {
			var cycleCount int
			if err := a.DB.QueryRow(
				`SELECT count(*) FROM item_events WHERE item_id=$1 AND kind=$2`, itemID, cycleKind,
			).Scan(&cycleCount); err != nil {
				log.Println("Error counting cycle-kind events:", err)
				return c.JSON(500, "internal server error")
			}
			if cycleCount <= 1 {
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
		if err := recomputeStockStats(tx, itemID, intervalMinDays, intervalMaxDays, eventKindForType(itemType)); err != nil {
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

// recomputeStockStats re-derives a consumable/durable item's day-based
// interval estimate (avg/min/max_days, last_logged, predicted_next) after a
// log/edit/delete of a real cycle event. This no longer drives the primary
// "how much stock is left" signal for consumable - that's StockCount now,
// a real derived quantity (see enrichItems) - but it's still what feeds
// monthlyEquivalent/cadenceBuckets and the "predicted next purchase"
// calendar entry, so it stays: recalibrated by blending the observed
// elapsed time into the *existing* range rather than overwriting it from
// scratch, using only the single most recent real gap.
// cycleKind scopes the date query to the type's real cycle event
// (eventKindForType(itemType) - 'consumed' for consumable, 'replacement'
// for durable) - 'purchase' (restock) and 'adjustment' (manual correction)
// rows are deliberately excluded, or a restock/correction would masquerade
// as a real usage-cadence data point.
func recomputeStockStats(tx *sql.Tx, itemID uuid.UUID, fallbackMinDays, fallbackMaxDays int, cycleKind string) error {
	// DISTINCT occurred_at, not one row per event: logging several units in
	// one occasion is legitimate (kept as separate item_events rows, not
	// deduped away), but it's still a single occasion - counting it as a
	// same-day data point would insert a spurious 0-day gap into the
	// recalibration.
	rows, err := tx.Query(
		`SELECT DISTINCT occurred_at FROM item_events WHERE item_id=$1 AND kind=$2 ORDER BY occurred_at DESC LIMIT 2`,
		itemID, cycleKind,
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

	predictedNext := lastLogged.AddDate(0, 0, maxDays)
	if _, err := tx.Exec(
		`UPDATE item_stock_profiles SET interval_min_days=$1, interval_max_days=$2, last_logged=$3, predicted_next=$4 WHERE item_id=$5`,
		minDays, maxDays, lastLogged, predictedNext, itemID,
	); err != nil {
		return err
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
//
// None of the above applies to a bank-linked item: its price/interval/dates
// come from the linked payment_series (enrichItems), are physically NULL in
// tracked_items (see tracked_items_bank_link_derived_fields), and writing
// to them here would be a CHECK-constraint violation, not just pointless -
// see the seriesID.Valid branch below, which updates name/category/notes
// only and returns before any of this recurrence/price logic runs.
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
	// Left-joined against both subtype tables (see trackedItemColumns) -
	// NULL on both sides for a bank-linked row, which takes the
	// name/category/notes-only branch below instead of unwrapping them.
	var nullCadenceLastLogged, nullStockLastLogged sql.NullTime
	var nullAvgIntervalDays, nullIntervalMinDays, nullIntervalMaxDays sql.NullInt64
	var seriesID uuid.NullUUID
	err = a.DB.QueryRow(
		`SELECT ti.type, ti.cadence_last_logged, ti.cadence_interval_days, ti.stock_last_logged, ti.interval_min_days, ti.interval_max_days, ti.series_id
		 FROM tracked_items_full ti
		 WHERE ti.id=$1 AND ti.user_id=$2`,
		itemID, userID,
	).Scan(&itemType, &nullCadenceLastLogged, &nullAvgIntervalDays, &nullStockLastLogged, &nullIntervalMinDays, &nullIntervalMaxDays, &seriesID)
	if err == sql.ErrNoRows {
		return c.JSON(404, "item not found")
	}
	if err != nil {
		log.Println("Error loading item to update:", err)
		return c.JSON(500, "internal server error")
	}

	// A bank-linked item's price/cadence come from its linked series, not
	// this form - editing one used to be a silent no-op (the value was
	// stored but always overridden at read time by enrichItems); now that
	// those columns are physically NULL for a bank-linked row, writing to
	// them here would be a CHECK-constraint violation, not just pointless.
	// Only name/category/notes are genuinely editable regardless of link
	// status.
	if seriesID.Valid {
		res, err := a.DB.Exec(
			`UPDATE tracked_items SET name=$1, category=$2, notes=$3 WHERE id=$4 AND user_id=$5`,
			req.Name, req.Category, notes, itemID, userID,
		)
		if err != nil {
			log.Println("Error updating bank-linked item:", err)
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

	isStockType := itemType == "consumable" || itemType == "durable"
	var lastLogged time.Time
	if isStockType {
		lastLogged = nullStockLastLogged.Time
	} else {
		lastLogged = nullCadenceLastLogged.Time
	}
	avgIntervalDays := int(nullAvgIntervalDays.Int64)
	intervalMinDays := int(nullIntervalMinDays.Int64)
	intervalMaxDays := int(nullIntervalMaxDays.Int64)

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

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	res, err := tx.Exec(
		`UPDATE tracked_items SET name=$1, category=$2, notes=$3, price=$4 WHERE id=$5 AND user_id=$6`,
		req.Name, req.Category, notes, req.Price, itemID, userID,
	)
	if err != nil {
		log.Println("Error updating item:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "item not found")
	}
	if isStockType {
		if _, err := tx.Exec(
			`UPDATE item_stock_profiles SET interval_min_days=$1, interval_max_days=$2, predicted_next=$3 WHERE item_id=$4`,
			intervalMinDays, intervalMaxDays, predictedNext, itemID,
		); err != nil {
			log.Println("Error updating item stock profile:", err)
			return c.JSON(500, "internal server error")
		}
	} else {
		if _, err := tx.Exec(
			`UPDATE item_cadence_schedules SET interval_days=$1, predicted_next=$2 WHERE item_id=$3`,
			avgIntervalDays, predictedNext, itemID,
		); err != nil {
			log.Println("Error updating item cadence schedule:", err)
			return c.JSON(500, "internal server error")
		}
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing item update:", err)
		return c.JSON(500, "internal server error")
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
	// item_stock_profiles has no row for a bank-linked item (a consumable/
	// durable item can be bank-linked too - see validTrackItemTypes), so
	// this must be a nullable scan target even though the guard below means
	// it's only unwrapped once we know the item isn't bank-linked.
	var nullLastLogged sql.NullTime
	var intervalMinDays, intervalMaxDays sql.NullInt64
	var seriesID uuid.NullUUID
	err = a.DB.QueryRow(
		`SELECT ti.type, sp.last_logged, sp.interval_min_days, sp.interval_max_days, ti.series_id
		 FROM tracked_items ti LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id
		 WHERE ti.id=$1 AND ti.user_id=$2`,
		itemID, userID,
	).Scan(&itemType, &nullLastLogged, &intervalMinDays, &intervalMaxDays, &seriesID)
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
	if seriesID.Valid {
		return c.JSON(409, "this item is tracked automatically from linked bank payments")
	}
	lastLogged := nullLastLogged.Time

	minDays := int(intervalMinDays.Int64)
	newMaxDays := int(intervalMaxDays.Int64) + extendIntervalIncrement(minDays, int(intervalMaxDays.Int64))
	predictedNext := lastLogged.AddDate(0, 0, newMaxDays)

	// Ownership already verified by the SELECT above (itemID belongs to
	// userID or this would have 404'd already) - item_stock_profiles has no
	// user_id of its own to re-check against.
	if _, err := a.DB.Exec(
		`UPDATE item_stock_profiles SET interval_max_days=$1, predicted_next=$2 WHERE item_id=$3`,
		newMaxDays, predictedNext, itemID,
	); err != nil {
		log.Println("Error extending item interval:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := a.loadSingleItem(userID, itemID)
	if err != nil {
		log.Println("Error loading extended item:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}

// currentStockCount computes an item's live derived stock count outside of
// enrichItems' batch query - same formula, single-item, used by the two
// stock-count-adjusting endpoints below to validate against the cap/floor
// before writing.
func currentStockCount(db *sql.DB, itemID uuid.UUID, cycleKind string) (int, error) {
	var purchaseCount, cycleCount, adjustmentCount int
	if err := db.QueryRow(
		`SELECT
		     count(*) FILTER (WHERE kind = 'purchase'),
		     count(*) FILTER (WHERE kind = $2),
		     count(*) FILTER (WHERE kind = 'adjustment')
		 FROM item_events WHERE item_id=$1`,
		itemID, cycleKind,
	).Scan(&purchaseCount, &cycleCount, &adjustmentCount); err != nil {
		return 0, err
	}
	count := purchaseCount - cycleCount - adjustmentCount
	if count < 0 {
		count = 0
	}
	return count, nil
}

type addStockRequest struct {
	OccurredAt string   `json:"occurredAt"`
	Price      *float64 `json:"price"`
	Notes      string   `json:"notes"`
	// How many units this purchase adds - defaults to 1. Bought a 12-pack in
	// one trip? One call with quantity=12, same as repeating the call 12
	// times (a click, effectively). Mirrors the existing "several
	// item_events rows for one multi-unit purchase occasion" convention
	// used elsewhere (see recomputeStockStats' DISTINCT-occurred_at
	// comment).
	Quantity *int `json:"quantity"`
}

// POST /items/:id/backup - wrapped in requireAuth. Restocking: records that
// unit(s) have been bought, adding to real derived stock (see
// currentStockCount/enrichItems - StockCount is never a stored number, it's
// count(kind='purchase') - count(the type's cycle kind) - count('adjustment')
// computed from the events already loaded). Each unit is its own
// item_events row (kind='purchase') so it shows up in History/spend totals
// individually. Route/handler name kept from the original two-bin "backup"
// design this replaced (a boolean flag, then a count, then a consumed_at
// timestamp - all superseded by pure event-derivation, see
// server/db/migrations/00004_tracked_items.sql) - this is now the general
// restock mechanism for real stock quantity, not just spares-in-reserve.
func (a *App) addStockPurchase(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}

	var req addStockRequest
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
	var seriesID uuid.NullUUID
	err = a.DB.QueryRow(
		`SELECT ti.type, sp.interval_min_days, sp.interval_max_days, ti.series_id
		 FROM tracked_items ti LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id
		 WHERE ti.id=$1 AND ti.user_id=$2`,
		itemID, userID,
	).Scan(&itemType, &intervalMinDays, &intervalMaxDays, &seriesID)
	if err == sql.ErrNoRows {
		return c.JSON(404, "item not found")
	}
	if err != nil {
		log.Println("Error loading item to add stock:", err)
		return c.JSON(500, "internal server error")
	}
	if itemType != "consumable" && itemType != "durable" {
		return c.JSON(400, "only consumable/durable items track stock")
	}
	if !intervalMinDays.Valid || !intervalMaxDays.Valid {
		return c.JSON(400, "item has no stock range set yet")
	}
	if seriesID.Valid {
		return c.JSON(409, "this item is tracked automatically from linked bank payments")
	}

	currentCount, err := currentStockCount(a.DB, itemID, eventKindForType(itemType))
	if err != nil {
		log.Println("Error counting existing stock:", err)
		return c.JSON(500, "internal server error")
	}
	if currentCount+quantity > maxStockCount {
		return c.JSON(400, fmt.Sprintf("stock count can't exceed %d", maxStockCount))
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
			`INSERT INTO item_events (id, item_id, occurred_at, kind, price, notes, created_at) VALUES ($1,$2,$3,'purchase',$4,$5,$6)`,
			eventID, itemID, occurredAt, price, eventNotes, time.Now().UTC(),
		); err != nil {
			log.Println("Error logging stock purchase:", err)
			return c.JSON(500, "internal server error")
		}
	}

	if err := tx.Commit(); err != nil {
		log.Println("Error committing stock purchase:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := a.loadSingleItem(userID, itemID)
	if err != nil {
		log.Println("Error loading item after stock purchase:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}

type adjustStockCountRequest struct {
	Count int `json:"count"`
}

// PATCH /items/:id/backup - wrapped in requireAuth. A direct correction to
// the derived stock count (fix a miscount, remove a unit that broke or was
// given away) - deliberately separate from addStockPurchase/logItemEvent.
// Since the count is derived (see currentStockCount/enrichItems), "setting"
// it to a lower number inserts that many kind='adjustment' rows - a real
// item_events row so the correction is visible in history, but explicitly
// excluded from recomputeStockStats' recalibration query so a correction
// never masquerades as real usage-cadence data. You can't set it *higher*
// this way: manufacturing stock without a real purchase would misrepresent
// spend history, so an increase is rejected - go through POST
// /items/:id/backup for that instead.
func (a *App) adjustStockCount(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}

	var req adjustStockCountRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	if req.Count < 0 || req.Count > maxStockCount {
		return c.JSON(400, fmt.Sprintf("count must be between 0 and %d", maxStockCount))
	}

	var itemType string
	var intervalMinDays, intervalMaxDays sql.NullInt64
	var seriesID uuid.NullUUID
	err = a.DB.QueryRow(
		`SELECT ti.type, sp.interval_min_days, sp.interval_max_days, ti.series_id
		 FROM tracked_items ti LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id
		 WHERE ti.id=$1 AND ti.user_id=$2`,
		itemID, userID,
	).Scan(&itemType, &intervalMinDays, &intervalMaxDays, &seriesID)
	if err == sql.ErrNoRows {
		return c.JSON(404, "item not found")
	}
	if err != nil {
		log.Println("Error loading item to adjust stock count:", err)
		return c.JSON(500, "internal server error")
	}
	if itemType != "consumable" && itemType != "durable" {
		return c.JSON(400, "only consumable/durable items track stock")
	}
	if !intervalMinDays.Valid || !intervalMaxDays.Valid {
		return c.JSON(400, "item has no stock range set yet")
	}
	if seriesID.Valid {
		return c.JSON(409, "this item is tracked automatically from linked bank payments")
	}

	currentCount, err := currentStockCount(a.DB, itemID, eventKindForType(itemType))
	if err != nil {
		log.Println("Error counting existing stock:", err)
		return c.JSON(500, "internal server error")
	}
	if req.Count > currentCount {
		return c.JSON(400, "count can't exceed the current stock count - log a real purchase instead")
	}

	toAdjust := currentCount - req.Count
	if toAdjust > 0 {
		tx, err := a.DB.Begin()
		if err != nil {
			log.Println("Error starting transaction:", err)
			return c.JSON(500, "internal server error")
		}
		defer tx.Rollback()

		for i := 0; i < toAdjust; i++ {
			eventID, err := uuid.NewRandom()
			if err != nil {
				return c.JSON(500, "failed to generate UUID")
			}
			if _, err := tx.Exec(
				`INSERT INTO item_events (id, item_id, occurred_at, kind, created_at) VALUES ($1,$2,$3,'adjustment',$4)`,
				eventID, itemID, a.userToday(userID), time.Now().UTC(),
			); err != nil {
				log.Println("Error correcting stock count:", err)
				return c.JSON(500, "internal server error")
			}
		}

		if err := tx.Commit(); err != nil {
			log.Println("Error committing stock count correction:", err)
			return c.JSON(500, "internal server error")
		}
	}

	updated, err := a.loadSingleItem(userID, itemID)
	if err != nil {
		log.Println("Error loading item after adjusting stock count:", err)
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
	var seriesID uuid.NullUUID
	err = a.DB.QueryRow(`DELETE FROM tracked_items WHERE id=$1 AND user_id=$2 RETURNING series_id`, itemID, userID).Scan(&seriesID)
	if err == sql.ErrNoRows {
		return c.JSON(404, "item not found")
	}
	if err != nil {
		log.Println("Error deleting item:", err)
		return c.JSON(500, "internal server error")
	}
	if seriesID.Valid {
		// The item row (and its series_id) is already gone via the DELETE
		// above - detachSeriesFromItem recomputes the series' own status
		// from scratch (back to 'suggested'/'pending'/'categorized' as
		// appropriate, see its own doc comment) rather than a hardcoded
		// 'dismissed', which would have permanently hidden this series from
		// GET /items/linkable-payments and blocked ever re-linking the
		// same real payment after a delete.
		if err := a.detachSeriesFromItem(seriesID.UUID); err != nil {
			log.Println("Error reverting payment series after item delete:", err)
		}
	}
	return c.JSON(200, map[string]string{"status": "deleted"})
}

// GET /items/linkable-payments - wrapped in requireAuth. Powers the
// link-picker UI in the item detail panel - see "Item-linking picker
// rework" in docs/ideas/pattern-recognizer.md. Replaces the old
// getBankCounterparties (grouped by raw counterparty_name, no recurrence
// bar at all) with a read against payment_series, which is already
// amount-scoped and recurrence-aware by construction (see
// server/payment_series.go). Deliberately returns the *full* linkable
// candidate set (every series not already tracked or dismissed,
// regardless of status/occurrence_count) rather than pre-filtering
// server-side: the picker applies a type-aware quality bar itself
// (subscription/obligation want a real recurring cadence -
// status != 'pending'; a consumable's whole point is a fixed-price
// repurchase habit like a vending machine, so it allows 'pending' too
// once occurrence_count clears 3) - and, when the user actually searches
// by name, shows anything matching regardless of that bar. That search
// fallback is also what replaces the old "Add custom pattern" free-text
// escape hatch entirely: every synced transaction, even a brand-new
// merchant's first-ever charge, already has a real (if 1-occurrence)
// payment_series row the moment it's synced, so there's never a case
// with literally nothing to search for and pick - unlike the old
// pattern-only picker, every result here is inherently amount-scoped.
func (a *App) getLinkablePaymentSeries(c *echo.Context) error {
	userID := userIDFromContext(c)
	rows, err := a.DB.Query(
		`SELECT ps.id, ps.currency, ps.amount_mean, ps.amount_stddev, ps.occurrence_count,
		        ps.first_seen, ps.last_seen, ps.avg_interval_days, ps.confidence, ps.status,
		        ps.resolved_name, ps.resolved_category
		 FROM payment_series_resolved ps
		 WHERE ps.user_id = $1 AND ps.status <> 'dismissed'
		   AND NOT EXISTS (SELECT 1 FROM tracked_items ti WHERE ti.series_id = ps.id)
		 ORDER BY ps.confidence DESC`,
		userID,
	)
	if err != nil {
		log.Println("Error querying linkable payment series:", err)
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()

	suggestions := []paymentSeriesSuggestion{}
	for rows.Next() {
		var s paymentSeriesSuggestion
		var amountStddev float64
		var avgIntervalDays sql.NullFloat64
		var firstSeen, lastSeen sql.NullTime
		if err := rows.Scan(&s.ID, &s.Currency, &s.AmountMean, &amountStddev, &s.OccurrenceCount,
			&firstSeen, &lastSeen, &avgIntervalDays, &s.Confidence, &s.Status,
			&s.DisplayName, &s.Category); err != nil {
			log.Println("Error scanning linkable payment series:", err)
			continue
		}
		if firstSeen.Valid {
			s.FirstSeen = firstSeen.Time.Format("2006-01-02")
		}
		if lastSeen.Valid {
			s.LastSeen = lastSeen.Time.Format("2006-01-02")
		}
		if avgIntervalDays.Valid {
			v := avgIntervalDays.Float64
			s.AvgIntervalDays = &v
		}
		if s.AmountMean != 0 {
			s.AmountVaries = amountStddev/s.AmountMean > amountVariesThreshold
		}
		suggestions = append(suggestions, s)
	}
	return c.JSON(200, suggestions)
}

type trackPaymentSeriesRequest struct {
	ItemName string `json:"itemName"`
	ItemType string `json:"itemType"`
	Category string `json:"category"`
}

var validTrackItemTypes = map[string]bool{"consumable": true, "subscription": true, "durable": true, "obligation": true}

// POST /payment-series/:id/track - wrapped in requireAuth. The "track as
// item" action from docs/ideas/pattern-recognizer.md: creates a real
// tracked_items row already linked to this series (tracked_items.series_id,
// see 00004_tracked_items.sql) instead of the old two-step "create
// item, then separately add-bank-link" flow - there's no reason to split
// those into two requests when the series already fully determines the
// item's starting cadence/price. One series can back at most one item
// (tracked_items.series_id is a plain column, not a join table) -
// deliberate: it structurally rules out linking a second, different
// series into an already-tracked item, which is what the design doc's
// "aggregator cross-link" concern (two different Google Play subscriptions
// accidentally merged into one item) was about - there's simply no second
// slot to put it in.
//
// Only sets the item's own category (the small household/health/digital/
// home/finance/transport taxonomy - see CATEGORIES in lib/jinsei.ts), not
// the Expense-page category (Groceries/Bills & Subscriptions/...) - those
// are two unrelated vocabularies. Use POST .../categorize separately (or
// first) for the latter.
func (a *App) trackPaymentSeries(c *echo.Context) error {
	userID := userIDFromContext(c)
	seriesID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid payment series id")
	}

	var req trackPaymentSeriesRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	req.ItemName = strings.TrimSpace(req.ItemName)
	if req.ItemName == "" {
		return c.JSON(400, "itemName is required")
	}
	if !validTrackItemTypes[req.ItemType] {
		return c.JSON(400, "invalid item type")
	}
	if req.Category == "" {
		return c.JSON(400, "category is required")
	}

	var seriesExists, alreadyTracked bool
	err = a.DB.QueryRow(
		`SELECT EXISTS(SELECT 1 FROM payment_series WHERE id=$1 AND user_id=$2),
		        EXISTS(SELECT 1 FROM tracked_items WHERE series_id=$1 AND user_id=$2)`,
		seriesID, userID,
	).Scan(&seriesExists, &alreadyTracked)
	if err != nil {
		log.Println("Error loading payment series to track:", err)
		return c.JSON(500, "internal server error")
	}
	if !seriesExists {
		return c.JSON(404, "payment series not found")
	}
	if alreadyTracked {
		return c.JSON(409, "this payment series is already tracked as an item")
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

	// No price/avg_interval_days/last_logged/predicted_next here - those
	// columns are NULL for any bank-linked row (enforced by the
	// tracked_items_bank_link_derived_fields CHECK) and are always computed
	// live from the series + its matched transactions by enrichItems on the
	// loadSingleItem call below, never seeded/snapshotted at creation.
	if _, err := tx.Exec(
		`INSERT INTO tracked_items (id, user_id, name, type, category, series_id, created_at)
		 VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		itemID, userID, req.ItemName, req.ItemType, req.Category, seriesID, time.Now().UTC(),
	); err != nil {
		log.Println("Error creating tracked item from payment series:", err)
		return c.JSON(500, "internal server error")
	}
	if _, err := tx.Exec(
		`UPDATE payment_series SET status='tracked', clean_name=$1, updated_at=now() WHERE id=$2`,
		req.ItemName, seriesID,
	); err != nil {
		log.Println("Error linking payment series to item:", err)
		return c.JSON(500, "internal server error")
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing track:", err)
		return c.JSON(500, "internal server error")
	}

	created, err := a.loadSingleItem(userID, itemID)
	if err != nil {
		log.Println("Error loading item after track:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, created)
}

type linkItemSeriesRequest struct {
	SeriesID string `json:"seriesId"`
}

// POST /items/:id/link-series - wrapped in requireAuth. Companion to
// /payment-series/:id/track: track creates a new item pre-linked to a
// series in one step, this attaches a series to an item that already
// exists (the "+" flow inside an already-open item's detail panel - see
// docs/ideas/pattern-recognizer.md, "Item-linking picker rework"). Same
// one-series-per-item rule as track: both sides must currently be
// unlinked.
func (a *App) linkItemSeries(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}

	var req linkItemSeriesRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	seriesID, err := uuid.Parse(req.SeriesID)
	if err != nil {
		return c.JSON(400, "invalid seriesId")
	}

	var itemName, itemType string
	var itemSeriesID uuid.NullUUID
	err = a.DB.QueryRow(`SELECT name, type, series_id FROM tracked_items WHERE id=$1 AND user_id=$2`, itemID, userID).
		Scan(&itemName, &itemType, &itemSeriesID)
	if err == sql.ErrNoRows {
		return c.JSON(404, "item not found")
	}
	if err != nil {
		log.Println("Error loading item to link series:", err)
		return c.JSON(500, "internal server error")
	}
	if itemSeriesID.Valid {
		return c.JSON(409, "item is already linked to a payment")
	}

	var seriesExists, seriesAlreadyTracked bool
	err = a.DB.QueryRow(
		`SELECT EXISTS(SELECT 1 FROM payment_series WHERE id=$1 AND user_id=$2),
		        EXISTS(SELECT 1 FROM tracked_items WHERE series_id=$1 AND user_id=$2)`,
		seriesID, userID,
	).Scan(&seriesExists, &seriesAlreadyTracked)
	if err != nil {
		log.Println("Error loading payment series to link:", err)
		return c.JSON(500, "internal server error")
	}
	if !seriesExists {
		return c.JSON(404, "payment series not found")
	}
	if seriesAlreadyTracked {
		return c.JSON(409, "this payment series is already tracked as an item")
	}

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	// Wipe the item's manual price immediately, not just leave it to be
	// overridden at read time - tracked_items_price_bank_link_chk enforces
	// this from here on anyway (see 00004_tracked_items.sql), so
	// there's no longer a stale copy for anything to leak. The interval/date
	// row belongs to whichever subtype table this item's type uses - delete
	// it rather than leave it behind: those columns are meaningless the
	// moment the item is bank-linked (enrichItems derives them live from the
	// series instead), and re-linking later would otherwise resurrect
	// whatever stale row was left here.
	if _, err := tx.Exec(
		`UPDATE tracked_items SET series_id=$1, price=NULL WHERE id=$2`,
		seriesID, itemID,
	); err != nil {
		log.Println("Error linking item to series:", err)
		return c.JSON(500, "internal server error")
	}
	if itemType == "consumable" || itemType == "durable" {
		if _, err := tx.Exec(`DELETE FROM item_stock_profiles WHERE item_id=$1`, itemID); err != nil {
			log.Println("Error clearing item stock profile on link:", err)
			return c.JSON(500, "internal server error")
		}
	} else {
		if _, err := tx.Exec(`DELETE FROM item_cadence_schedules WHERE item_id=$1`, itemID); err != nil {
			log.Println("Error clearing item cadence schedule on link:", err)
			return c.JSON(500, "internal server error")
		}
	}
	if _, err := tx.Exec(
		`UPDATE payment_series SET status='tracked', clean_name=$1, updated_at=now() WHERE id=$2`,
		itemName, seriesID,
	); err != nil {
		log.Println("Error linking series to item:", err)
		return c.JSON(500, "internal server error")
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing link:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := a.loadSingleItem(userID, itemID)
	if err != nil {
		log.Println("Error loading item after link:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}

// DELETE /items/:id/link-series - wrapped in requireAuth. Detaches the
// item's linked series and reverts it to manual logging - the "remove
// link" half of linkItemSeries, and the same revert-on-detach logic
// deleteItem uses when the item itself (not just the link) goes away.
func (a *App) unlinkItemSeries(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}

	var seriesID uuid.NullUUID
	var itemType string
	if err := a.DB.QueryRow(`SELECT type, series_id FROM tracked_items WHERE id=$1 AND user_id=$2`, itemID, userID).Scan(&itemType, &seriesID); err != nil {
		if err == sql.ErrNoRows {
			return c.JSON(404, "item not found")
		}
		log.Println("Error loading item to unlink:", err)
		return c.JSON(500, "internal server error")
	}
	if !seriesID.Valid {
		return c.JSON(400, "item has no linked payment")
	}

	// The item needs a real row in whichever subtype table its type uses the
	// moment series_id goes NULL, so it has something to fall back to for
	// manual tracking (see 00004_tracked_items.sql - neither
	// table allows a NULL interval). Snapshot whatever enrichItems is
	// currently deriving for it (the same numbers the UI showed a second
	// ago) rather than duplicating that derivation logic here.
	current, err := a.loadSingleItem(userID, itemID)
	if err != nil {
		log.Println("Error loading item before unlink:", err)
		return c.JSON(500, "internal server error")
	}
	lastLogged, err := time.Parse("2006-01-02", current.LastLogged)
	if err != nil {
		log.Println("Error parsing lastLogged before unlink:", err)
		return c.JSON(500, "internal server error")
	}
	predictedNext, err := time.Parse("2006-01-02", current.PredictedNext)
	if err != nil {
		log.Println("Error parsing predictedNext before unlink:", err)
		return c.JSON(500, "internal server error")
	}

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	if itemType == "consumable" || itemType == "durable" {
		// A bank-linked stock item never had a real min/max range - a series'
		// cadence is a single derived number, not a band (enrichItems leaves
		// IntervalMinDays/MaxDays nil for any bank-linked item). Synthesize a
		// starting +-15% band around that number (the same tolerance ratio
		// payment_series.go already uses for amount clustering) rather than
		// leave the item without a profile row at all - the next real log
		// recalibrates it via recomputeStockStats anyway, same as any other
		// manually-tracked stock item's range.
		avg := current.AvgIntervalDays
		minDays := int(math.Round(float64(avg) * 0.85))
		if minDays < 1 {
			minDays = 1
		}
		maxDays := int(math.Round(float64(avg) * 1.15))
		if maxDays < minDays {
			maxDays = minDays
		}
		if _, err := tx.Exec(
			`INSERT INTO item_stock_profiles (item_id, interval_min_days, interval_max_days, last_logged, predicted_next) VALUES ($1,$2,$3,$4,$5)`,
			itemID, minDays, maxDays, lastLogged, predictedNext,
		); err != nil {
			log.Println("Error creating item stock profile on unlink:", err)
			return c.JSON(500, "internal server error")
		}
	} else {
		if _, err := tx.Exec(
			`INSERT INTO item_cadence_schedules (item_id, interval_days, last_logged, predicted_next) VALUES ($1,$2,$3,$4)`,
			itemID, current.AvgIntervalDays, lastLogged, predictedNext,
		); err != nil {
			log.Println("Error creating item cadence schedule on unlink:", err)
			return c.JSON(500, "internal server error")
		}
	}

	if _, err := tx.Exec(
		`UPDATE tracked_items SET series_id=NULL, price=$1 WHERE id=$2`,
		current.Price, itemID,
	); err != nil {
		log.Println("Error unlinking item series:", err)
		return c.JSON(500, "internal server error")
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing unlink:", err)
		return c.JSON(500, "internal server error")
	}
	// Same revert-on-detach as deleteItem - recomputes status
	// ('suggested'/'pending'/'categorized') instead of a hardcoded
	// 'dismissed', which would have permanently hidden this series from
	// GET /items/linkable-payments. See detachSeriesFromItem's doc
	// comment in server/payment_series.go.
	if err := a.detachSeriesFromItem(seriesID.UUID); err != nil {
		log.Println("Error reverting payment series on unlink:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := a.loadSingleItem(userID, itemID)
	if err != nil {
		log.Println("Error loading item after unlink:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}
