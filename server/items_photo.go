package main

import (
	"github.com/devnyxie/relorum/items"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// respondItem answers with the item as it is now.
func (a *App) respondItem(c *echo.Context, userID, itemID uuid.UUID) error {
	item, err := items.LoadSingleItem(a.DB, a.userToday(userID), userID, itemID)
	if err != nil {
		return mapItemError(c, err)
	}
	return c.JSON(200, item)
}
