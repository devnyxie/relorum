package main

import (
	"encoding/json"
	"log"
	"strings"
	"time"

	"github.com/devnyxie/relorum/aggregate"
	"github.com/devnyxie/relorum/items"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// This file is the HTTP layer for tracked-item category/merchant/keyword
// bindings (see server/db/migrations/00012_item_bindings.sql) - the
// category/merchant/keyword sibling of POST /payment-series/:id/track
// (items.go's trackPaymentSeries). Kept as its own file rather than folded
// into items.go, matching how linking.go's domain functions already sit
// alongside items.go's own without being part of it.

type createItemFromBindingRequest struct {
	Kind               string `json:"kind"` // "category" | "merchant" | "keyword"
	Category           string `json:"category,omitempty"`
	MerchantID         string `json:"merchantId,omitempty"`
	Keyword            string `json:"keyword,omitempty"`
	ItemName           string `json:"itemName"`
	ItemType           string `json:"itemType"`
	ItemCategory       string `json:"itemCategory"`
	PlanningVisibility string `json:"planningVisibility,omitempty"`
}

// POST /items/from-binding - wrapped in requireAuth. Creates a tracked
// item bound to a whole category, merchant, or keyword pattern instead of
// one specific recurring payment.
func (a *App) createItemFromBinding(c *echo.Context) error {
	userID := userIDFromContext(c)

	var req createItemFromBindingRequest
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
	switch req.ItemType {
	case "consumable", "durable", "subscription", "obligation":
	default:
		return c.JSON(400, "invalid item type")
	}
	if req.ItemCategory == "" {
		return c.JSON(400, "category is required")
	}
	planningVisibility, err := resolvePlanningVisibility(req.PlanningVisibility)
	if err != nil {
		return c.JSON(400, err.Error())
	}

	req.Category = strings.TrimSpace(req.Category)
	req.Keyword = strings.TrimSpace(req.Keyword)

	var bindingMerchantID uuid.NullUUID
	switch req.Kind {
	case "category":
		if req.Category == "" {
			return c.JSON(400, "category is required for a category binding")
		}
	case "merchant":
		id, err := uuid.Parse(req.MerchantID)
		if err != nil {
			return c.JSON(400, "invalid merchantId")
		}
		bindingMerchantID = uuid.NullUUID{UUID: id, Valid: true}
	case "keyword":
		if req.Keyword == "" {
			return c.JSON(400, "keyword is required for a keyword binding")
		}
	default:
		return c.JSON(400, "invalid binding kind")
	}

	today := a.userToday(userID)

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	itemID, err := items.CreateFromBinding(tx, userID, req.ItemType, req.ItemName, req.ItemCategory, req.Kind, req.Category, bindingMerchantID, req.Keyword, planningVisibility)
	if err != nil {
		log.Println("Error creating item from binding:", err)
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

type attachItemBindingRequest struct {
	Kind       string `json:"kind"` // "category" | "merchant" | "keyword"
	Category   string `json:"category,omitempty"`
	MerchantID string `json:"merchantId,omitempty"`
	Keyword    string `json:"keyword,omitempty"`
}

// POST /items/:id/binding - wrapped in requireAuth. Binds an *existing*
// item to a whole category/merchant/keyword pattern - the binding
// counterpart to items.go's linkItemSeries (which links an existing item
// to one specific payment series instead). Mirrors createItemFromBinding's
// request parsing above, minus the item-creation fields.
func (a *App) attachItemBinding(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}

	var req attachItemBindingRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	req.Category = strings.TrimSpace(req.Category)
	req.Keyword = strings.TrimSpace(req.Keyword)

	var bindingMerchantID uuid.NullUUID
	switch req.Kind {
	case "category":
		if req.Category == "" {
			return c.JSON(400, "category is required for a category binding")
		}
	case "merchant":
		id, err := uuid.Parse(req.MerchantID)
		if err != nil {
			return c.JSON(400, "invalid merchantId")
		}
		bindingMerchantID = uuid.NullUUID{UUID: id, Valid: true}
	case "keyword":
		if req.Keyword == "" {
			return c.JSON(400, "keyword is required for a keyword binding")
		}
	default:
		return c.JSON(400, "invalid binding kind")
	}

	row, err := items.LoadOwned(a.DB, userID, itemID)
	if err != nil {
		return mapItemError(c, err)
	}
	if row.IsLinked() {
		return c.JSON(409, "item is already linked to a payment")
	}

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	if err := items.AttachBinding(tx, itemID, row.Type, req.Kind, req.Category, bindingMerchantID, req.Keyword); err != nil {
		log.Println("Error attaching binding to item:", err)
		return c.JSON(500, "internal server error")
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing binding attach:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := items.LoadSingleItem(a.DB, a.userToday(userID), userID, itemID)
	if err != nil {
		log.Println("Error loading item after binding attach:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}

// DELETE /items/:id/binding - wrapped in requireAuth. Detaches the item's
// category/merchant/keyword binding and reverts it to manual logging -
// the binding counterpart to items.go's unlinkItemSeries. No
// payment_series-side revert needed here (unlike unlinkItemSeries's call
// to a.detachSeriesFromItem): a binding isn't backed by one payment_series
// row with its own status to revert, it's a live predicate re-evaluated
// on every read.
func (a *App) unbindItem(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}

	row, err := items.LoadOwned(a.DB, userID, itemID)
	if err != nil {
		return mapItemError(c, err)
	}
	if !row.BindingKind.Valid {
		return c.JSON(400, "item has no binding")
	}
	today := a.userToday(userID)

	current, err := items.LoadSingleItem(a.DB, today, userID, itemID)
	if err != nil {
		log.Println("Error loading item before unbind:", err)
		return c.JSON(500, "internal server error")
	}
	lastLogged, err := time.Parse("2006-01-02", current.LastLogged)
	if err != nil {
		log.Println("Error parsing lastLogged before unbind:", err)
		return c.JSON(500, "internal server error")
	}
	predictedNext, err := time.Parse("2006-01-02", current.PredictedNext)
	if err != nil {
		log.Println("Error parsing predictedNext before unbind:", err)
		return c.JSON(500, "internal server error")
	}

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	if err := items.DetachBinding(tx, itemID, row.Type, current.AvgIntervalDays, lastLogged, predictedNext, current.Price); err != nil {
		log.Println("Error unbinding item:", err)
		return c.JSON(500, "internal server error")
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing unbind:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := items.LoadSingleItem(a.DB, today, userID, itemID)
	if err != nil {
		log.Println("Error loading item after unbind:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}

type bindingPreviewSample struct {
	DisplayName string  `json:"displayName"`
	Amount      float64 `json:"amount"`
	Date        *string `json:"date,omitempty"`
}

type bindingPreviewResponse struct {
	OccurrenceCount int                    `json:"occurrenceCount"`
	AmountMean      float64                `json:"amountMean"`
	Samples         []bindingPreviewSample `json:"samples"`
}

// GET /items/binding-preview?kind=category|merchant|keyword&category=&
// merchantId=&keyword= - wrapped in requireAuth. Lets the Add Item modal
// show a live match count/sample before committing to a binding - the
// main safety net for a keyword binding specifically, where a typo'd or
// too-broad pattern is easy to write and otherwise only discovered after
// the item already exists.
func (a *App) previewItemBinding(c *echo.Context) error {
	userID := userIDFromContext(c)

	var predicate aggregate.Predicate
	switch kind := c.QueryParam("kind"); kind {
	case "category":
		category := strings.TrimSpace(c.QueryParam("category"))
		if category == "" {
			return c.JSON(400, "category is required")
		}
		predicate = aggregate.Predicate{Kind: "category", Category: category}
	case "merchant":
		id, err := uuid.Parse(c.QueryParam("merchantId"))
		if err != nil {
			return c.JSON(400, "invalid merchantId")
		}
		predicate = aggregate.Predicate{Kind: "merchant", MerchantID: id}
	case "keyword":
		keyword := strings.TrimSpace(c.QueryParam("keyword"))
		if keyword == "" {
			return c.JSON(400, "keyword is required")
		}
		predicate = aggregate.Predicate{Kind: "keyword", KeywordPattern: keyword}
	default:
		return c.JSON(400, "invalid binding kind")
	}

	agg, err := aggregate.Aggregate(a.DB, userID, predicate)
	if err != nil {
		log.Println("Error previewing item binding:", err)
		return c.JSON(500, "internal server error")
	}

	resp := bindingPreviewResponse{OccurrenceCount: agg.OccurrenceCount, AmountMean: agg.AmountMean, Samples: []bindingPreviewSample{}}
	for i, t := range agg.Transactions {
		if i >= 5 {
			break
		}
		s := bindingPreviewSample{Amount: t.Amount}
		if t.CounterpartyName.Valid && t.CounterpartyName.String != "" {
			s.DisplayName = t.CounterpartyName.String
		} else if t.Description.Valid {
			s.DisplayName = t.Description.String
		}
		if t.BookingDate.Valid {
			d := t.BookingDate.Time.Format("2006-01-02")
			s.Date = &d
		}
		resp.Samples = append(resp.Samples, s)
	}

	return c.JSON(200, resp)
}
