package main

import (
	"encoding/json"
	"log"
	"time"

	"github.com/devnyxie/relorum/items"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// POST /items/:id/view - wrapped in requireAuth.
func (a *App) markItemViewed(c *echo.Context) error {
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}
	if err := items.MarkViewed(a.DB, userIDFromContext(c), itemID, time.Now()); err != nil {
		return mapItemError(c, err)
	}
	return c.NoContent(204)
}

// PUT /items/:id/pin {"pinned": bool} - wrapped in requireAuth.
func (a *App) setItemPinned(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}
	var req struct {
		Pinned *bool `json:"pinned"`
	}
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil || req.Pinned == nil {
		return c.JSON(400, `body must be {"pinned": bool}`)
	}
	if err := items.SetPinned(a.DB, userID, itemID, *req.Pinned, time.Now()); err != nil {
		return mapItemError(c, err)
	}
	updated, err := items.LoadSingleItem(a.DB, a.userToday(userID), userID, itemID)
	if err != nil {
		log.Println("Error loading item after pin update:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}
