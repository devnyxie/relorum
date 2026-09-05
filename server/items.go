package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/devnyxie/jinsei-loop/items"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// This file is the HTTP layer for the tracked-item domain: parse params,
// decode JSON, call into server/items (the domain package - see its own
// package doc for why cadence and stock items are two separate modules
// instead of one generic "Item" routing on type internally), and encode
// the result. All cadence/stock math, guards, and persistence live there.

// countryTimezones maps a user's stored country (see users.country,
// Settings' Country select) to the IANA timezone used to compute "today"
// for fixed-cadence roll-forward decisions - the server's own clock only
// knows the current instant, not which calendar day that is for a specific
// human. Deliberately just the countries already offered in the Settings
// country picker (see PROFILE_COUNTRIES in settings-app.tsx) - every one of
// them maps to exactly one timezone except "US", left unmapped on purpose
// since a single country code can't pick one of several US zones.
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

func startOfUTCDay(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}

// userToday returns the start of "today" (as a UTC-midnight time.Time, the
// same shape every date-only column already uses) in the given user's own
// timezone, derived from their stored country. Falls back to the server's
// UTC day if the country isn't in countryTimezones (e.g. "US") - a
// documented, narrow gap, not a silent wrong answer. Passed explicitly into
// every server/items function that needs "now" as a calendar day, rather
// than that package querying the users table itself.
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

// mapItemError translates a server/items package error into the HTTP
// response every handler below already expects - centralizing this
// mapping is what keeps each handler a thin decode -> call -> encode
// wrapper instead of repeating the same error-to-status chain.
func mapItemError(c *echo.Context, err error) error {
	switch {
	case errors.Is(err, items.ErrNotFound):
		return c.JSON(404, "item not found")
	case errors.Is(err, items.ErrBankLinked):
		return c.JSON(409, err.Error())
	case errors.Is(err, items.ErrWrongType):
		return c.JSON(400, "item type does not support this operation")
	case errors.Is(err, items.ErrNoStockRange):
		return c.JSON(400, err.Error())
	case errors.Is(err, items.ErrEventNotFound):
		return c.JSON(404, err.Error())
	case errors.Is(err, items.ErrLastEvent), errors.Is(err, items.ErrLastCycleEvent):
		return c.JSON(400, err.Error())
	case errors.Is(err, items.ErrCountExceedsStock):
		return c.JSON(400, err.Error())
	case errors.Is(err, items.ErrIntervalMinRequired), errors.Is(err, items.ErrIntervalMaxRequired),
		errors.Is(err, items.ErrIntervalDaysRequired), errors.Is(err, items.ErrPriceRequired):
		return c.JSON(400, err.Error())
	}
	var onceCycle *items.OnceCycleError
	if errors.As(err, &onceCycle) {
		return c.JSON(409, onceCycle.Error())
	}
	var capErr items.ErrStockCapExceeded
	if errors.As(err, &capErr) {
		return c.JSON(400, capErr.Error())
	}
	log.Println("Error:", err)
	return c.JSON(500, "internal server error")
}

// --- handlers -------------------------------------------------------------

// GET /items - wrapped in requireAuth (see main.go)
func (a *App) getItems(c *echo.Context) error {
	userID := userIDFromContext(c)
	result, err := items.LoadItemsForUser(a.DB, a.userToday(userID), userID)
	if err != nil {
		log.Println("Error loading items:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, result)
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
// estimate learned/recalibrated over time from logged history; subscription/
// obligation take an explicit intervalDays computed client-side from
// whatever cadence preset the user picked (weekly/monthly/yearly/custom) -
// keeping that preset-to-days mapping in one place (the frontend) instead
// of duplicating it here.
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

	var stockMin, stockMax, cadenceInterval int
	switch req.Type {
	case "consumable", "durable":
		if req.IntervalMinDays == nil || *req.IntervalMinDays <= 0 {
			return c.JSON(400, "intervalMinDays is required for "+req.Type+"s")
		}
		if req.IntervalMaxDays == nil || *req.IntervalMaxDays < *req.IntervalMinDays {
			return c.JSON(400, "intervalMaxDays must be set and >= intervalMinDays")
		}
		stockMin, stockMax = *req.IntervalMinDays, *req.IntervalMaxDays
	case "subscription", "obligation":
		if req.IntervalDays == nil || *req.IntervalDays <= 0 {
			return c.JSON(400, "intervalDays is required for "+req.Type+"s")
		}
		if req.Price == nil {
			return c.JSON(400, "price is required for "+req.Type+"s")
		}
		cadenceInterval = *req.IntervalDays
	default:
		return c.JSON(400, "invalid item type")
	}

	trimmedNotes := strings.TrimSpace(req.Notes)
	notes := sql.NullString{String: trimmedNotes, Valid: trimmedNotes != ""}
	today := a.userToday(userID)

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	var itemID uuid.UUID
	if items.IsStockType(req.Type) {
		itemID, err = items.StockCreate(tx, userID, req.Type, req.Name, req.Category, notes, req.Price, stockMin, stockMax, anchorDate)
	} else {
		itemID, err = items.CadenceCreate(tx, userID, req.Type, req.Name, req.Category, notes, req.Price, cadenceInterval, anchorDate, today)
	}
	if err != nil {
		log.Println("Error creating item:", err)
		return c.JSON(500, "internal server error")
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing item creation:", err)
		return c.JSON(500, "internal server error")
	}

	created, err := items.LoadSingleItem(a.DB, today, userID, itemID)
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
	trimmedNotes := strings.TrimSpace(req.Notes)
	notes := sql.NullString{String: trimmedNotes, Valid: trimmedNotes != ""}

	row, err := items.LoadOwned(a.DB, userID, itemID)
	if err != nil {
		return mapItemError(c, err)
	}
	today := a.userToday(userID)

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	if items.IsStockType(row.Type) {
		_, err = items.StockLogEvent(tx, userID, itemID, occurredAt, req.Price, notes)
	} else {
		_, err = items.CadenceLogEvent(tx, userID, itemID, occurredAt, req.Price, notes, today)
	}
	if err != nil {
		return mapItemError(c, err)
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing item log:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := items.LoadSingleItem(a.DB, today, userID, itemID)
	if err != nil {
		log.Println("Error loading logged item:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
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
	trimmedNotes := strings.TrimSpace(req.Notes)
	notes := sql.NullString{String: trimmedNotes, Valid: trimmedNotes != ""}

	row, err := items.LoadOwned(a.DB, userID, itemID)
	if err != nil {
		return mapItemError(c, err)
	}
	today := a.userToday(userID)

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	if items.IsStockType(row.Type) {
		err = items.StockUpdateEvent(tx, userID, itemID, eventID, occurredAt, req.Price, notes)
	} else {
		err = items.CadenceUpdateEvent(tx, userID, itemID, eventID, occurredAt, req.Price, notes, today)
	}
	if err != nil {
		return mapItemError(c, err)
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing item event update:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := items.LoadSingleItem(a.DB, today, userID, itemID)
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

	row, err := items.LoadOwned(a.DB, userID, itemID)
	if err != nil {
		return mapItemError(c, err)
	}
	today := a.userToday(userID)

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	if items.IsStockType(row.Type) {
		err = items.StockDeleteEvent(tx, userID, itemID, eventID)
	} else {
		err = items.CadenceDeleteEvent(tx, userID, itemID, eventID, today)
	}
	if err != nil {
		return mapItemError(c, err)
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing item event deletion:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := items.LoadSingleItem(a.DB, today, userID, itemID)
	if err != nil {
		log.Println("Error loading item after event deletion:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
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
// creation. A bank-linked item's price/interval/dates come from its linked
// payment_series instead - only name/category/notes are genuinely editable
// regardless of link status.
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

	row, err := items.LoadOwned(a.DB, userID, itemID)
	if err != nil {
		return mapItemError(c, err)
	}
	today := a.userToday(userID)

	if row.SeriesID.Valid {
		if err := items.UpdateBasicFields(a.DB, userID, itemID, req.Name, req.Category, notes); err != nil {
			return mapItemError(c, err)
		}
	} else if items.IsStockType(row.Type) {
		if req.IntervalDays != nil {
			return c.JSON(400, row.Type+" items use intervalMinDays/intervalMaxDays, not intervalDays")
		}
		if err := items.StockUpdate(a.DB, userID, itemID, req.Name, req.Category, notes, req.Price, req.IntervalMinDays, req.IntervalMaxDays); err != nil {
			return mapItemError(c, err)
		}
	} else {
		if req.IntervalMinDays != nil || req.IntervalMaxDays != nil {
			return c.JSON(400, "intervalMinDays/intervalMaxDays only apply to consumable/durable items")
		}
		if err := items.CadenceUpdate(a.DB, userID, itemID, req.Name, req.Category, notes, req.Price, req.IntervalDays, today); err != nil {
			return mapItemError(c, err)
		}
	}

	updated, err := items.LoadSingleItem(a.DB, today, userID, itemID)
	if err != nil {
		log.Println("Error loading updated item:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}

// POST /items/:id/extend - wrapped in requireAuth. Widens a consumable/
// durable's stock range when the estimate ran out before the real thing
// did. No request body: there's nothing to configure per-call.
func (a *App) extendItemInterval(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}

	if err := items.StockExtendInterval(a.DB, userID, itemID); err != nil {
		if errors.Is(err, items.ErrWrongType) {
			return c.JSON(400, "only consumable/durable items have a stock range to extend")
		}
		return mapItemError(c, err)
	}

	updated, err := items.LoadSingleItem(a.DB, a.userToday(userID), userID, itemID)
	if err != nil {
		log.Println("Error loading extended item:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}

type addStockRequest struct {
	OccurredAt string   `json:"occurredAt"`
	Price      *float64 `json:"price"`
	Notes      string   `json:"notes"`
	// How many units this purchase adds - defaults to 1.
	Quantity *int `json:"quantity"`
}

// POST /items/:id/backup - wrapped in requireAuth. Restocking: records that
// unit(s) have been bought, adding to real derived stock.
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
	trimmedNotes := strings.TrimSpace(req.Notes)
	notes := sql.NullString{String: trimmedNotes, Valid: trimmedNotes != ""}

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	if err := items.StockAddPurchase(tx, userID, itemID, occurredAt, req.Price, notes, quantity); err != nil {
		if errors.Is(err, items.ErrWrongType) {
			return c.JSON(400, "only consumable/durable items track stock")
		}
		return mapItemError(c, err)
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing stock purchase:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := items.LoadSingleItem(a.DB, a.userToday(userID), userID, itemID)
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
// the derived stock count. Rejects an increase - go through POST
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
	if req.Count < 0 || req.Count > items.MaxStockCount {
		return c.JSON(400, fmt.Sprintf("count must be between 0 and %d", items.MaxStockCount))
	}

	today := a.userToday(userID)
	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	if err := items.StockAdjustCount(tx, userID, itemID, req.Count, today); err != nil {
		if errors.Is(err, items.ErrWrongType) {
			return c.JSON(400, "only consumable/durable items track stock")
		}
		return mapItemError(c, err)
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing stock count correction:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := items.LoadSingleItem(a.DB, today, userID, itemID)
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

	seriesID, err := items.Delete(a.DB, userID, itemID)
	if err != nil {
		return mapItemError(c, err)
	}
	if seriesID.Valid {
		// detachSeriesFromItem (server/payment_series.go) recomputes the
		// series' own status from scratch rather than a hardcoded
		// 'dismissed', which would have permanently hidden it from
		// GET /items/linkable-payments and blocked ever re-linking the
		// same real payment after a delete.
		if err := a.detachSeriesFromItem(seriesID.UUID); err != nil {
			log.Println("Error reverting payment series after item delete:", err)
		}
	}
	return c.JSON(200, map[string]string{"status": "deleted"})
}

// GET /items/linkable-payments - wrapped in requireAuth. Powers the
// link-picker UI in the item detail panel. Reads directly against
// payment_series (not the items package - this is a PaymentSeries-domain
// read with no item-side mutation or type branching at all), the same
// duplicated-with-payment_series_api.go's getPaymentSeries shape flagged
// as its own separate cleanup (see the architecture review's Candidate C).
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

// POST /payment-series/:id/track - wrapped in requireAuth. Creates a real
// tracked_items row already linked to this series - the series already
// fully determines the item's starting cadence/price, so there's no reason
// to split this into "create item, then separately add-bank-link". Only
// sets the item's own category (the household/health/digital/home/
// finance/transport taxonomy), not the Expense-page category - those are
// two unrelated vocabularies.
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

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	itemID, err := items.CreateFromSeries(tx, userID, seriesID, req.ItemType, req.ItemName, req.Category)
	if err != nil {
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

	created, err := items.LoadSingleItem(a.DB, a.userToday(userID), userID, itemID)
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
// exists. Same one-series-per-item rule as track: both sides must
// currently be unlinked.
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

	row, err := items.LoadOwned(a.DB, userID, itemID)
	if err != nil {
		return mapItemError(c, err)
	}
	if row.SeriesID.Valid {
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

	if err := items.AttachSeries(tx, itemID, row.Type, seriesID); err != nil {
		log.Println("Error linking item to series:", err)
		return c.JSON(500, "internal server error")
	}
	if _, err := tx.Exec(
		`UPDATE payment_series SET status='tracked', clean_name=$1, updated_at=now() WHERE id=$2`,
		row.Name, seriesID,
	); err != nil {
		log.Println("Error linking series to item:", err)
		return c.JSON(500, "internal server error")
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing link:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := items.LoadSingleItem(a.DB, a.userToday(userID), userID, itemID)
	if err != nil {
		log.Println("Error loading item after link:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}

// DELETE /items/:id/link-series - wrapped in requireAuth. Detaches the
// item's linked series and reverts it to manual logging.
func (a *App) unlinkItemSeries(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}

	row, err := items.LoadOwned(a.DB, userID, itemID)
	if err != nil {
		return mapItemError(c, err)
	}
	if !row.SeriesID.Valid {
		return c.JSON(400, "item has no linked payment")
	}
	seriesID := row.SeriesID.UUID
	today := a.userToday(userID)

	// Snapshot whatever EnrichItems is currently deriving for this item
	// (the same numbers the UI showed a second ago) rather than
	// duplicating that derivation logic here - the item needs a real row
	// in whichever subtype table its type uses the moment series_id goes
	// NULL, since neither subtype table allows a NULL interval.
	current, err := items.LoadSingleItem(a.DB, today, userID, itemID)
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

	if err := items.DetachSeries(tx, itemID, row.Type, current.AvgIntervalDays, lastLogged, predictedNext, current.Price); err != nil {
		log.Println("Error unlinking item series:", err)
		return c.JSON(500, "internal server error")
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing unlink:", err)
		return c.JSON(500, "internal server error")
	}
	// Same revert-on-detach as deleteItem - recomputes status instead of a
	// hardcoded 'dismissed', which would have permanently hidden this
	// series from GET /items/linkable-payments. See
	// detachSeriesFromItem's doc comment in server/payment_series.go.
	if err := a.detachSeriesFromItem(seriesID); err != nil {
		log.Println("Error reverting payment series on unlink:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := items.LoadSingleItem(a.DB, today, userID, itemID)
	if err != nil {
		log.Println("Error loading item after unlink:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}
