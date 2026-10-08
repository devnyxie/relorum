package main

// HTTP layer for an item's tags (see server/tags and
// 00032_item_tags.sql), its own file like items_icon.go.

import (
	"encoding/json"
	"log"

	"github.com/devnyxie/relorum/items"
	"github.com/devnyxie/relorum/tags"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type setItemTagsRequest struct {
	TagIDs []uuid.UUID `json:"tagIds"`
	// Names to tag with that may not exist yet: reused if the user already
	// has one by that name (any case), created otherwise. Tagging with a
	// brand-new tag is then one request, not two.
	NewTags []string `json:"newTags"`
}

// PUT /items/:id/tags - wrapped in requireAuth. Replaces the item's tags
// and returns the updated item, like every other item mutation.
func (a *App) setItemTags(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}

	var req setItemTagsRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}

	if _, err := items.LoadOwned(a.DB, userID, itemID); err != nil {
		return mapItemError(c, err)
	}

	tx, err := a.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	tagIDs := req.TagIDs
	for _, name := range req.NewTags {
		tag, err := tags.FindOrCreate(tx, userID, name)
		if err != nil {
			return tags.RespondError(c, err)
		}
		tagIDs = append(tagIDs, tag.ID)
	}
	if err := tags.SetForItem(tx, userID, itemID, tagIDs); err != nil {
		return tags.RespondError(c, err)
	}
	if err := tx.Commit(); err != nil {
		log.Println("Error committing item tags:", err)
		return c.JSON(500, "internal server error")
	}

	updated, err := items.LoadSingleItem(a.DB, a.userToday(userID), userID, itemID)
	if err != nil {
		return mapItemError(c, err)
	}
	return c.JSON(200, updated)
}
