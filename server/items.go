package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/items"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
	"github.com/shopspring/decimal"
)

// This file is the HTTP layer for the tracked-item domain: parse params,
// decode JSON, call into server/items (the domain package - see its own
// package doc for why cadence and stock items are two separate modules
// instead of one generic "Item" routing on type internally), and encode
// the result. All cadence/stock math, guards, and persistence live there.

func startOfUTCDay(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}

// userToday returns the start of "today" (UTC-midnight) on the calendar of the
// user's own time zone. Passed explicitly into every server/items function
// that needs "now" as a calendar day, rather than that package querying
// users itself.
func (a *App) userToday(userID uuid.UUID) time.Time {
	return user.Today(a.DB, userID)
}

// resolvePlanningVisibility defaults an empty planningVisibility field to
// "auto" (its DB column default) and validates it against
// tracked_items_planning_visibility_chk - shared by every handler that
// creates or edits an item's supertype fields.
func resolvePlanningVisibility(v string) (string, error) {
	if v == "" {
		v = "auto"
	}
	if !items.IsValidPlanningVisibility(v) {
		return "", fmt.Errorf("invalid planningVisibility")
	}
	return v, nil
}

// mapItemError translates a server/items package error into the HTTP
// response every handler below already expects - centralizing this
// mapping is what keeps each handler a thin decode -> call -> encode
// wrapper instead of repeating the same error-to-status chain.
func mapItemError(c *echo.Context, err error) error {
	switch {
	case errors.Is(err, items.ErrNotFound):
		return c.JSON(404, "item not found")
	case errors.Is(err, items.ErrBadAmounts):
		return c.JSON(400, err.Error())
	case errors.Is(err, items.ErrRuleTaken), errors.Is(err, items.ErrChargeFromBank), errors.Is(err, items.ErrCurrencyFromBank),
		errors.Is(err, items.ErrAlreadyEnding), errors.Is(err, items.ErrNotEnding), errors.Is(err, items.ErrEnded),
		errors.Is(err, items.ErrOverlap), errors.Is(err, items.ErrNextFromPayments):
		return c.JSON(409, err.Error())
	case errors.Is(err, items.ErrResumeBeforeEnd), errors.Is(err, items.ErrPaidOffType), errors.Is(err, items.ErrCancelledType):
		return c.JSON(400, err.Error())
	case errors.Is(err, items.ErrRuleNotFound), errors.Is(err, items.ErrChargeNotFound):
		return c.JSON(404, err.Error())
	case errors.Is(err, items.ErrWrongType):
		return c.JSON(400, "item type does not support this operation")
	case errors.Is(err, items.ErrNoStockRange):
		return c.JSON(400, err.Error())
	case errors.Is(err, items.ErrEventNotFound):
		return c.JSON(404, err.Error())
	case errors.Is(err, items.ErrLastEvent), errors.Is(err, items.ErrLastCycleEvent),
		errors.Is(err, items.ErrPurchaseCoversLoggedUsage):
		return c.JSON(400, err.Error())
	case errors.Is(err, items.ErrCountExceedsStock):
		return c.JSON(400, err.Error())
	case errors.Is(err, items.ErrOutOfStock):
		return c.JSON(409, err.Error())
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
	Type         string `json:"type"`
	Name         string `json:"name"`
	Page         string `json:"page"`
	AnchorDate   string `json:"anchorDate"`
	IntervalDays *int   `json:"intervalDays"`
	// IntervalSet when the user chose the interval of an item from the bank.
	IntervalSet     bool     `json:"intervalSet"`
	IntervalMinDays *int     `json:"intervalMinDays"`
	IntervalMaxDays *int     `json:"intervalMaxDays"`
	Price           *float64 `json:"price"`
	// Currency prices a manual item; one from the bank takes its charges'.
	Currency           string `json:"currency"`
	PlanningVisibility string `json:"planningVisibility"`
	// What the item starts from at the bank, if anything: a bill, a whole
	// shop, or specific charges. Its dates and price then come from them.
	Bank *bankSourceRequest `json:"bank"`
	// Ending, when it's known up front: a loan's last payment, a fixed term.
	Ending *endingRequest `json:"ending"`
}

type bankSourceRequest struct {
	SeriesID *uuid.UUID `json:"seriesId"`
	// Whole takes everything from the series' payee, not just its price.
	Whole      bool       `json:"whole"`
	MerchantID *uuid.UUID `json:"merchantId"`
	// AccountID scopes a shop to one account; omitted is every account.
	AccountID      *uuid.UUID  `json:"accountId"`
	TransactionIDs []uuid.UUID `json:"transactionIds"`
}

func (r *bankSourceRequest) source() items.BankSource {
	var s items.BankSource
	if r == nil {
		return s
	}
	if r.SeriesID != nil {
		s.SeriesID = uuid.NullUUID{UUID: *r.SeriesID, Valid: true}
	}
	s.Whole = r.Whole
	if r.MerchantID != nil {
		s.MerchantID = uuid.NullUUID{UUID: *r.MerchantID, Valid: true}
	}
	if r.AccountID != nil {
		s.AccountID = uuid.NullUUID{UUID: *r.AccountID, Valid: true}
	}
	s.TransactionIDs = r.TransactionIDs
	return s
}

// POST /items - wrapped in requireAuth. Recurrence differs by type:
// consumable/durable take a min/max day range (a learned stock-depletion
// estimate); subscription/obligation take an explicit intervalDays
// computed client-side from the chosen cadence preset, keeping that
// mapping in one place (the frontend). An item started from the bank takes
// its dates and price from its charges instead of anchorDate/price.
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
	source := req.Bank.source()
	fromBank := !source.Empty()
	if req.Name == "" || (req.AnchorDate == "" && !fromBank) {
		return c.JSON(400, "name and anchorDate are required")
	}
	var anchorDate time.Time
	if !fromBank {
		var err error
		if anchorDate, err = time.Parse("2006-01-02", req.AnchorDate); err != nil {
			return c.JSON(400, "anchorDate must be YYYY-MM-DD")
		}
	}

	var schedule items.Schedule
	switch req.Type {
	case "consumable", "durable":
		if req.IntervalMinDays == nil || *req.IntervalMinDays <= 0 {
			return c.JSON(400, "intervalMinDays is required for "+req.Type+"s")
		}
		if req.IntervalMaxDays == nil || *req.IntervalMaxDays < *req.IntervalMinDays {
			return c.JSON(400, "intervalMaxDays must be set and >= intervalMinDays")
		}
		schedule.MinDays, schedule.MaxDays = *req.IntervalMinDays, *req.IntervalMaxDays
	case "subscription", "obligation":
		if req.IntervalDays == nil || *req.IntervalDays <= 0 {
			return c.JSON(400, "intervalDays is required for "+req.Type+"s")
		}
		if req.Price == nil && !fromBank {
			return c.JSON(400, "price is required for "+req.Type+"s")
		}
		schedule.IntervalDays, schedule.IntervalSet = *req.IntervalDays, req.IntervalSet
	default:
		return c.JSON(400, "invalid item type")
	}

	trimmedPage := strings.TrimSpace(req.Page)
	page := sql.NullString{String: trimmedPage, Valid: trimmedPage != ""}
	today := a.userToday(userID)

	planningVisibility, err := resolvePlanningVisibility(req.PlanningVisibility)
	if err != nil {
		return c.JSON(400, err.Error())
	}
	var ending *items.EndingInput
	if req.Ending != nil {
		in, problem := req.Ending.parse(today)
		if problem != "" {
			return c.JSON(400, problem)
		}
		ending = &in
	}
	if !fromBank {
		ok, err := fx.Selectable(a.DB, req.Currency)
		if err != nil {
			log.Println("Error checking currency:", err)
			return c.JSON(500, "internal server error")
		}
		if !ok {
			return c.JSON(400, "currency is required")
		}
	}

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	var itemID uuid.UUID
	switch {
	case fromBank:
		itemID, err = items.CreateFromBank(tx, userID, req.Type, req.Name, page, schedule, planningVisibility, source, today)
	case items.IsStockType(req.Type):
		itemID, err = items.StockCreate(tx, userID, req.Type, req.Name, req.Currency, page, req.Price, schedule.MinDays, schedule.MaxDays, anchorDate, planningVisibility)
	default:
		itemID, err = items.CadenceCreate(tx, userID, req.Type, req.Name, req.Currency, page, req.Price, schedule.IntervalDays, anchorDate, planningVisibility)
	}
	if err == nil && ending != nil {
		err = items.End(tx, userID, itemID, *ending, today)
	}
	if err != nil {
		return mapItemError(c, err)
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
	if isCharge, err := items.IsCharge(a.DB, itemID, eventID); err != nil || isCharge {
		if err == nil {
			err = items.ErrChargeFromBank
		}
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
		err = items.CadenceUpdateEvent(tx, userID, itemID, eventID, occurredAt, req.Price, notes)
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

// DELETE /items/:id/history/:eventId - wrapped in requireAuth.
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

	isCharge, err := items.IsCharge(tx, itemID, eventID)
	switch {
	case err != nil:
	case isCharge:
		err = items.RemoveCharge(tx, userID, itemID, eventID)
	case items.IsStockType(row.Type):
		err = items.StockDeleteEvent(tx, userID, itemID, eventID)
	default:
		err = items.CadenceDeleteEvent(tx, userID, itemID, eventID)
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
	Name string `json:"name"`
	Page string `json:"page"`
	// AnchorDate is when an item with nothing paid yet is first due.
	AnchorDate      string   `json:"anchorDate"`
	IntervalDays    *int     `json:"intervalDays"`
	IntervalMinDays *int     `json:"intervalMinDays"`
	IntervalMaxDays *int     `json:"intervalMaxDays"`
	Price           *float64 `json:"price"`
	// Currency prices a manual item; one from the bank takes its charges'.
	Currency           string `json:"currency"`
	PlanningVisibility string `json:"planningVisibility"`
}

// PATCH /items/:id - wrapped in requireAuth. Name/page always
// editable. Recurrence editing differs by type, same split as createItem
// (intervalDays for subscription/obligation, min/max range for consumable/
// durable); type itself stays locked. A manual item's currency can change:
// the price sent is in the old one and is converted at today's rate. Tags
// have their own endpoint, PUT /items/:id/tags.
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
	if req.Name == "" {
		return c.JSON(400, "name is required")
	}
	trimmedPage := strings.TrimSpace(req.Page)
	page := sql.NullString{String: trimmedPage, Valid: trimmedPage != ""}

	planningVisibility, err := resolvePlanningVisibility(req.PlanningVisibility)
	if err != nil {
		return c.JSON(400, err.Error())
	}

	row, err := items.LoadOwned(a.DB, userID, itemID)
	if err != nil {
		return mapItemError(c, err)
	}
	today := a.userToday(userID)

	price := req.Price
	recurrency := req.Currency != "" && req.Currency != row.Currency
	if recurrency {
		ok, err := fx.Selectable(a.DB, req.Currency)
		if err != nil {
			log.Println("Error checking currency:", err)
			return c.JSON(500, "internal server error")
		}
		if !ok {
			return c.JSON(400, "unknown currency")
		}
		if price != nil {
			converted, err := a.FX.Convert(c.Request().Context(), decimal.NewFromFloat(*price), row.Currency, req.Currency, today)
			if errors.Is(err, fx.ErrNoRate) {
				return c.JSON(400, "no exchange rate for that currency yet")
			}
			if err != nil {
				log.Println("Error converting item price:", err)
				return c.JSON(500, "internal server error")
			}
			amount := converted.Amount.InexactFloat64()
			price = &amount
		}
	}

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting item update:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	if items.IsStockType(row.Type) {
		if req.AnchorDate != "" {
			return c.JSON(400, "anchorDate only applies to subscription/obligation items")
		}
		if req.IntervalDays != nil {
			return c.JSON(400, row.Type+" items use intervalMinDays/intervalMaxDays, not intervalDays")
		}
		err = items.StockUpdate(tx, userID, itemID, req.Name, page, price, req.IntervalMinDays, req.IntervalMaxDays, planningVisibility)
	} else {
		if req.IntervalMinDays != nil || req.IntervalMaxDays != nil {
			return c.JSON(400, "intervalMinDays/intervalMaxDays only apply to consumable/durable items")
		}
		schedule := items.CadenceSchedule{IntervalDays: req.IntervalDays}
		if req.AnchorDate != "" {
			firstDue, err := time.Parse("2006-01-02", req.AnchorDate)
			if err != nil {
				return c.JSON(400, "anchorDate must be YYYY-MM-DD")
			}
			schedule.FirstDue = &firstDue
		}
		err = items.CadenceUpdate(tx, userID, itemID, req.Name, page, price, schedule, planningVisibility)
	}
	if err == nil && recurrency {
		err = items.SetCurrency(tx, userID, itemID, req.Currency)
	}
	if err != nil {
		return mapItemError(c, err)
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing item update:", err)
		return c.JSON(500, "internal server error")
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

// POST /items/bulk-delete - wrapped in requireAuth. Deletes whichever of
// the given items are the caller's, in one transaction, and returns the ids
// actually deleted.
func (a *App) bulkDeleteItems(c *echo.Context) error {
	var req struct {
		IDs []uuid.UUID `json:"ids"`
	}
	if err := c.Bind(&req); err != nil || len(req.IDs) == 0 {
		return c.JSON(400, "ids are required")
	}
	if len(req.IDs) > maxBulkItems {
		return c.JSON(400, fmt.Sprintf("at most %d items at a time", maxBulkItems))
	}

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting bulk delete:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()
	deleted, err := items.DeleteMany(tx, userIDFromContext(c), req.IDs)
	if err != nil {
		log.Println("Error bulk deleting items:", err)
		return c.JSON(500, "internal server error")
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing bulk delete:", err)
		return c.JSON(500, "internal server error")
	}
	if deleted == nil {
		deleted = []uuid.UUID{}
	}
	return c.JSON(200, map[string]any{"deleted": deleted})
}

const maxBulkItems = 500

// DELETE /items/:id - wrapped in requireAuth
func (a *App) deleteItem(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting item delete:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()
	if err := items.Delete(tx, userID, itemID); err != nil {
		return mapItemError(c, err)
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing item delete:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]string{"status": "deleted"})
}
