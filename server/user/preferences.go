package user

import (
	"log"

	"github.com/devnyxie/relorum/auth"
	"github.com/labstack/echo/v5"
)

// Preferences are the user's on/off choices for how the app behaves.
type Preferences struct {
	// Gates whether a manual category correction is also recorded into
	// category_corrections for review - never whether the correction saves.
	ShareCategorizationCorrections bool `json:"share_categorization_corrections"`
	// Whether Expenses shows the all-banks Overview tab.
	ShowExpensesOverview bool `json:"show_expenses_overview"`
}

const preferenceColumns = "share_categorization_corrections, show_expenses_overview"

func (p *Preferences) scanTargets() []any {
	return []any{&p.ShareCategorizationCorrections, &p.ShowExpensesOverview}
}

// UpdatePreferences - PATCH /users/me/preferences - wrapped in requireAuth.
// Partial: only the fields sent change. Returns every preference.
func (s *Service) UpdatePreferences(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	var req struct {
		ShareCategorizationCorrections *bool `json:"share_categorization_corrections"`
		ShowExpensesOverview           *bool `json:"show_expenses_overview"`
	}
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	var p Preferences
	err := s.DB.QueryRow(
		`UPDATE users SET
		   share_categorization_corrections = COALESCE($1, share_categorization_corrections),
		   show_expenses_overview = COALESCE($2, show_expenses_overview)
		 WHERE id = $3
		 RETURNING `+preferenceColumns,
		req.ShareCategorizationCorrections, req.ShowExpensesOverview, userID,
	).Scan(p.scanTargets()...)
	if err != nil {
		log.Println("Error updating preferences:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, p)
}
