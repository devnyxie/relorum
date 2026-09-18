package main

// This file is the HTTP layer for the icon override (see
// server/db/migrations/00021_item_icons.sql and server/items/icon.go) -
// kept as its own file rather than added to items.go (frozen, see
// server/app_compat.go), matching how items_bindings.go already sits
// alongside it for the same reason.
//
// Considered extracting a shared "parse id -> decode JSON -> dispatch ->
// reload+respond" helper for this handler, since the shape repeats what
// items_bindings.go's attachItemBinding/unbindItem do. Checked those two
// directly: both do real pre-mutation work (loading the current row,
// checking link state, parsing dates the domain call needs, running
// inside a hand-managed transaction) that doesn't compress into a single
// generic "mutate" call without the helper growing pre/post hooks - a
// leakier abstraction than the duplication it would remove. After
// excluding those two, setItemIcon would be the helper's only real
// caller today - one adapter, not two, so the seam isn't real yet. Left
// as a plain handler matching items.SetIcon's own directness; if a
// second similarly-simple single-field /items/:id/* mutation shows up
// later, that's the moment to extract it.

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"

	"github.com/devnyxie/relorum/items"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type setItemIconRequest struct {
	IconKey      *string `json:"iconKey"`
	CustomIconID *string `json:"customIconId"`
}

// PATCH /items/:id/icon - wrapped in requireAuth. Sets, replaces, or
// clears (both fields omitted/null) an item's icon override - applies
// regardless of item type or bank-link status, see items.SetIcon.
func (a *App) setItemIcon(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}

	var req setItemIconRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}

	iconKey := sql.NullString{}
	if req.IconKey != nil {
		iconKey = sql.NullString{String: *req.IconKey, Valid: true}
	}
	var customIconID uuid.NullUUID
	if req.CustomIconID != nil {
		parsed, err := uuid.Parse(*req.CustomIconID)
		if err != nil {
			return c.JSON(400, "invalid customIconId")
		}
		customIconID = uuid.NullUUID{UUID: parsed, Valid: true}
	}

	if err := items.SetIcon(a.DB, userID, itemID, iconKey, customIconID); err != nil {
		switch {
		case errors.Is(err, items.ErrIconConflict), errors.Is(err, items.ErrInvalidIconKey):
			return c.JSON(400, err.Error())
		case errors.Is(err, items.ErrCustomIconNotFound):
			return c.JSON(404, err.Error())
		}
		return mapItemError(c, err)
	}

	updated, err := items.LoadSingleItem(a.DB, a.userToday(userID), userID, itemID)
	if err != nil {
		log.Println("Error loading item after icon update:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, updated)
}
