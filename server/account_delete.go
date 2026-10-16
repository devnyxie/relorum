package main

import (
	"log"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/user"
	"github.com/labstack/echo/v5"
)

type deleteAccountRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

// DELETE /users/me - wrapped in requireAuth. Spans packages, so it lives
// here: confirm (user), revoke bank consents (bank), then delete the user -
// every owned row cascades - and finally clear stored icon images.
func (a *App) deleteAccount(c *echo.Context) error {
	var req deleteAccountRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	if err := a.User.ConfirmDeletion(c, req.Email, req.Password); err != nil {
		if status, msg, ok := user.ReauthStatus(err); ok {
			return c.JSON(status, msg)
		}
		log.Println("Error confirming account deletion:", err)
		return c.JSON(500, "internal server error")
	}

	userID := userIDFromContext(c)
	iconIDs, err := a.CustomIcons.IDsForUser(userID)
	if err != nil {
		log.Println("Error listing custom icons for deletion:", err)
		return c.JSON(500, "internal server error")
	}
	if err := a.Bank.RevokeAllForUser(userID); err != nil {
		log.Println("Error revoking bank consents:", err)
	}
	if _, err := a.DB.Exec(`DELETE FROM users WHERE id=$1`, userID); err != nil {
		log.Println("Error deleting user:", err)
		return c.JSON(500, "internal server error")
	}
	a.CustomIcons.DeleteObjects(c.Request().Context(), iconIDs)

	c.SetCookie(auth.SessionCookie("", -1))
	return c.NoContent(204)
}
