package user

import (
	"log"

	"github.com/devnyxie/relorum/auth"
	"github.com/labstack/echo/v5"
)

// UpdateExpensesOverview - PATCH /users/me/expenses-overview - wrapped in
// requireAuth. Whether Expenses shows the all-banks Overview tab.
func (s *Service) UpdateExpensesOverview(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	var req struct {
		Show *bool `json:"show_expenses_overview"`
	}
	if err := c.Bind(&req); err != nil || req.Show == nil {
		return c.JSON(400, "show_expenses_overview required")
	}
	if _, err := s.DB.Exec(`UPDATE users SET show_expenses_overview=$1 WHERE id=$2`, *req.Show, userID); err != nil {
		log.Println("Error updating expenses overview preference:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]bool{"show_expenses_overview": *req.Show})
}
