package main

import (
	"database/sql"
	"strings"
	"time"

	"github.com/devnyxie/relorum/items"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type cancelSubscriptionRequest struct {
	CancelledOn string `json:"cancelledOn"`
	PaidUntil   string `json:"paidUntil"`
	Notes       string `json:"notes"`
}

// POST /items/:id/cancellation - wrapped in requireAuth. Records that the
// user cancelled a subscription with its provider.
func (a *App) cancelSubscription(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}
	var req cancelSubscriptionRequest
	if err := decodeStrict(c, &req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	cancelledOn, err := time.Parse("2006-01-02", req.CancelledOn)
	if err != nil {
		return c.JSON(400, "cancelledOn must be YYYY-MM-DD")
	}
	if cancelledOn.After(a.userToday(userID)) {
		return c.JSON(400, "cancelledOn can't be in the future")
	}
	paidUntil, err := time.Parse("2006-01-02", req.PaidUntil)
	if err != nil {
		return c.JSON(400, "paidUntil must be YYYY-MM-DD")
	}
	notes := strings.TrimSpace(req.Notes)
	if len([]rune(notes)) > 500 {
		return c.JSON(400, "notes can be at most 500 characters")
	}
	return a.mutateItem(c, userID, itemID, func(q items.Querier) error {
		return items.Cancel(q, userID, itemID, cancelledOn, paidUntil, sql.NullString{String: notes, Valid: notes != ""})
	})
}

// DELETE /items/:id/cancellation - wrapped in requireAuth. Undoes a
// cancellation marked by mistake.
func (a *App) undoCancelSubscription(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}
	return a.mutateItem(c, userID, itemID, func(q items.Querier) error {
		return items.UndoCancel(q, userID, itemID)
	})
}

type resubscribeRequest struct {
	On string `json:"on"`
}

// POST /items/:id/resubscribe - wrapped in requireAuth. The same item
// carries on, history included.
func (a *App) resubscribe(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}
	var req resubscribeRequest
	if err := decodeStrict(c, &req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	on, err := time.Parse("2006-01-02", req.On)
	if err != nil {
		return c.JSON(400, "on must be YYYY-MM-DD")
	}
	today := a.userToday(userID)
	if on.After(today) {
		return c.JSON(400, "on can't be in the future")
	}
	return a.mutateItem(c, userID, itemID, func(q items.Querier) error {
		return items.Resubscribe(q, userID, itemID, on, today)
	})
}
