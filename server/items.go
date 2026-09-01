package main

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// maxGapSamples bounds the average-gap window to the last 6 dates (5 gaps) -
// a real change in usage rate surfaces within a few logs instead of being
// diluted by a year of history, while still smoothing out one-off early/
// late purchases better than a naive last-2 comparison.
const maxGapSamples = 6

const defaultConsumableIntervalDays = 30

// maxItemBankHistory caps how many matched bank transactions are returned
// as an item's history - mirrors the "don't need everything, just enough
// to show the story" framing used elsewhere in this app.
const maxItemBankHistory = 12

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
}

type item struct {
	ID              uuid.UUID          `json:"id"`
	Name            string             `json:"name"`
	Type            string             `json:"type"`
	Category        string             `json:"category"`
	AvgIntervalDays int                `json:"avgIntervalDays"`
	LastLogged      string             `json:"lastLogged"`
	PredictedNext   string             `json:"predictedNext"`
	Notes           *string            `json:"notes,omitempty"`
	History         []itemHistoryEvent `json:"history"`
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

// --- loading + bank-link enrichment --------------------------------------

type trackedItemRow struct {
	id              uuid.UUID
	name            string
	itemType        string
	category        string
	avgIntervalDays int
	lastLogged      time.Time
	predictedNext   time.Time
	notes           sql.NullString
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

	eventRows, err := a.DB.Query(
		fmt.Sprintf(`SELECT item_id, id, occurred_at, kind, price FROM item_events WHERE item_id IN (%s) ORDER BY occurred_at DESC`, placeholders),
		idArgs...,
	)
	if err != nil {
		return nil, err
	}
	eventsByItem := map[uuid.UUID][]itemHistoryEvent{}
	for eventRows.Next() {
		var itemID, eventID uuid.UUID
		var occurredAt time.Time
		var kind string
		var price sql.NullFloat64
		if err := eventRows.Scan(&itemID, &eventID, &occurredAt, &kind, &price); err != nil {
			continue
		}
		occurredAt = occurredAt.UTC()
		he := itemHistoryEvent{ID: eventID, Date: occurredAt.Format("2006-01-02"), Kind: kind}
		if price.Valid {
			p := price.Float64
			he.Price = &p
		}
		eventsByItem[itemID] = append(eventsByItem[itemID], he)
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
		`SELECT id, name, type, category, avg_interval_days, last_logged, predicted_next, notes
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
		if err := rows.Scan(&r.id, &r.name, &r.itemType, &r.category, &r.avgIntervalDays, &r.lastLogged, &r.predictedNext, &r.notes); err != nil {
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
		`SELECT id, name, type, category, avg_interval_days, last_logged, predicted_next, notes
		 FROM tracked_items WHERE user_id=$1 AND id=$2`,
		userID, itemID,
	).Scan(&r.id, &r.name, &r.itemType, &r.category, &r.avgIntervalDays, &r.lastLogged, &r.predictedNext, &r.notes)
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
	Type         string   `json:"type"`
	Name         string   `json:"name"`
	Category     string   `json:"category"`
	Notes        string   `json:"notes"`
	AnchorDate   string   `json:"anchorDate"`
	IntervalDays *int     `json:"intervalDays"`
	Price        *float64 `json:"price"`
}

// POST /items - wrapped in requireAuth. Recurrence differs genuinely by
// type: a consumable takes no interval input at all (it's learned from
// logged history, see recomputeConsumableStats); the other three take an
// explicit intervalDays computed client-side from whatever cadence/preset
// UI the user picked (weekly/monthly/yearly/custom, or 1m/3m/6m/1y/2y/
// custom) - keeping that preset-to-days mapping in one place (the
// frontend, where the options are defined) instead of duplicating it here.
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
	switch req.Type {
	case "consumable":
		avgIntervalDays = defaultConsumableIntervalDays
	case "subscription":
		if req.IntervalDays == nil || *req.IntervalDays <= 0 {
			return c.JSON(400, "intervalDays is required for subscriptions")
		}
		if req.Price == nil {
			return c.JSON(400, "price is required for subscriptions")
		}
		avgIntervalDays = *req.IntervalDays
	case "durable":
		if req.IntervalDays == nil || *req.IntervalDays <= 0 {
			return c.JSON(400, "intervalDays is required for durables")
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
	// The anchor date's meaning depends on the type - see the label switch
	// in add-item-modal.tsx. For consumable ("First logged")/durable ("Last
	// replaced") it's a real past event, so it seeds last_logged and a real
	// item_events row, and predictedNext is anchor+interval. For
	// subscription ("Next renewal")/obligation ("Due date") it's
	// forward-looking - nothing has actually happened yet, so the anchor
	// becomes predictedNext directly and no event is fabricated.
	// last_logged is NOT NULL, so it still gets a value (one interval
	// before the anchor) purely to keep the last_logged+avgIntervalDays ==
	// predicted_next invariant logItemEvent relies on - it's never shown as
	// a real log until one exists (see the hasHistory guards in
	// items-view.tsx/detail-panel.tsx).
	forwardLooking := req.Type == "subscription" || req.Type == "obligation"
	var lastLogged, predictedNext time.Time
	if forwardLooking {
		predictedNext = anchorDate
		lastLogged = anchorDate.AddDate(0, 0, -avgIntervalDays)
	} else {
		lastLogged = anchorDate
		predictedNext = anchorDate.AddDate(0, 0, avgIntervalDays)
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
		`INSERT INTO tracked_items (id, user_id, name, type, category, avg_interval_days, last_logged, predicted_next, notes, created_at)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
		itemID, userID, req.Name, req.Type, req.Category, avgIntervalDays, lastLogged, predictedNext, notes, time.Now().UTC(),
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
	var avgIntervalDays int
	err = a.DB.QueryRow(
		`SELECT type, avg_interval_days FROM tracked_items WHERE id=$1 AND user_id=$2`,
		itemID, userID,
	).Scan(&itemType, &avgIntervalDays)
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

	if itemType == "consumable" {
		if err := recomputeConsumableStats(tx, itemID, avgIntervalDays); err != nil {
			log.Println("Error recomputing consumable stats:", err)
			return c.JSON(500, "internal server error")
		}
	} else {
		predictedNext := occurredAt.AddDate(0, 0, avgIntervalDays)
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

func recomputeConsumableStats(tx *sql.Tx, itemID uuid.UUID, fallbackAvgIntervalDays int) error {
	rows, err := tx.Query(
		`SELECT occurred_at FROM item_events WHERE item_id=$1 ORDER BY occurred_at DESC LIMIT $2`,
		itemID, maxGapSamples,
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
	avgIntervalDays := averageGapDays(dates, fallbackAvgIntervalDays)
	predictedNext := lastLogged.AddDate(0, 0, avgIntervalDays)
	_, err = tx.Exec(
		`UPDATE tracked_items SET avg_interval_days=$1, last_logged=$2, predicted_next=$3 WHERE id=$4`,
		avgIntervalDays, lastLogged, predictedNext, itemID,
	)
	return err
}

type updateItemRequest struct {
	Name     string `json:"name"`
	Category string `json:"category"`
	Notes    string `json:"notes"`
}

// PATCH /items/:id - wrapped in requireAuth. Name/category/notes only -
// changing type/recurrence after creation is a separate, bigger problem
// not being solved here.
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

	res, err := a.DB.Exec(
		`UPDATE tracked_items SET name=$1, category=$2, notes=$3 WHERE id=$4 AND user_id=$5`,
		req.Name, req.Category, notes, itemID, userID,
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
