package main

import (
	"context"
	"errors"
	"log"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/instance"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type deleteAccountRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

// DELETE /users/me - wrapped in requireAuth.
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
	if err := a.removeAccount(c.Request().Context(), userIDFromContext(c)); err != nil {
		log.Println("Error deleting account:", err)
		return c.JSON(500, "internal server error")
	}
	c.SetCookie(auth.SessionCookie("", -1))
	return c.NoContent(204)
}

// DELETE /instance/members/:id - owner only.
func (a *App) removeMember(c *echo.Context) error {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid member id")
	}
	switch err := a.Instance.RemovableMember(id); {
	case errors.Is(err, instance.ErrNoSuchMember):
		return c.JSON(404, err.Error())
	case errors.Is(err, instance.ErrRemoveOwner):
		return c.JSON(409, err.Error())
	case err != nil:
		log.Println("Error checking member:", err)
		return c.JSON(500, "internal server error")
	}
	if err := a.removeAccount(c.Request().Context(), id); err != nil {
		log.Println("Error removing member:", err)
		return c.JSON(500, "internal server error")
	}
	return c.NoContent(204)
}

// removeAccount spans packages, so it lives here: revoke bank consents, then
// delete the user (every owned row cascades), then clear stored icon images.
func (a *App) removeAccount(ctx context.Context, userID uuid.UUID) error {
	iconIDs, err := a.CustomIcons.IDsForUser(userID)
	if err != nil {
		return err
	}
	if err := a.Bank.RevokeAllForUser(userID); err != nil {
		log.Println("Error revoking bank consents:", err)
	}
	if _, err := a.DB.Exec(`DELETE FROM users WHERE id=$1`, userID); err != nil {
		return err
	}
	a.CustomIcons.DeleteObjects(ctx, iconIDs)
	return nil
}
