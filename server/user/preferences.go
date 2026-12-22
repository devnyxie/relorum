package user

import (
	"errors"
	"log"

	"github.com/devnyxie/relorum/auth"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/labstack/echo/v5"
)

// Preferences are the user's choices for how the app behaves and how its
// list pages look.
type Preferences struct {
	// Gates whether a manual category correction is also recorded into
	// category_corrections for review - never whether the correction saves.
	ShareCategorizationCorrections bool `json:"share_categorization_corrections"`
	// Whether Expenses shows the all-banks Overview tab.
	ShowExpensesOverview bool   `json:"show_expenses_overview"`
	TrackedLayout        string `json:"tracked_layout"`
	TrackedSort          string `json:"tracked_sort"`
	TrackedSortDesc      bool   `json:"tracked_sort_desc"`
	WishlistLayout       string `json:"wishlist_layout"`
}

const preferenceColumns = "share_categorization_corrections, show_expenses_overview, tracked_layout, tracked_sort, tracked_sort_desc, wishlist_layout"

func (p *Preferences) scanTargets() []any {
	return []any{&p.ShareCategorizationCorrections, &p.ShowExpensesOverview, &p.TrackedLayout, &p.TrackedSort, &p.TrackedSortDesc, &p.WishlistLayout}
}

const checkViolation = "23514"

// UpdatePreferences - PATCH /users/me/preferences - wrapped in requireAuth.
// Partial: only the fields sent change. Returns every preference.
func (s *Service) UpdatePreferences(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	var req struct {
		ShareCategorizationCorrections *bool   `json:"share_categorization_corrections"`
		ShowExpensesOverview           *bool   `json:"show_expenses_overview"`
		TrackedLayout                  *string `json:"tracked_layout"`
		TrackedSort                    *string `json:"tracked_sort"`
		TrackedSortDesc                *bool   `json:"tracked_sort_desc"`
		WishlistLayout                 *string `json:"wishlist_layout"`
	}
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	var p Preferences
	err := s.DB.QueryRow(
		`UPDATE users SET
		   share_categorization_corrections = COALESCE($1, share_categorization_corrections),
		   show_expenses_overview = COALESCE($2, show_expenses_overview),
		   tracked_layout = COALESCE($3, tracked_layout),
		   tracked_sort = COALESCE($4, tracked_sort),
		   tracked_sort_desc = COALESCE($5, tracked_sort_desc),
		   wishlist_layout = COALESCE($6, wishlist_layout)
		 WHERE id = $7
		 RETURNING `+preferenceColumns,
		req.ShareCategorizationCorrections, req.ShowExpensesOverview,
		req.TrackedLayout, req.TrackedSort, req.TrackedSortDesc, req.WishlistLayout, userID,
	).Scan(p.scanTargets()...)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == checkViolation {
		return c.JSON(400, "unknown layout or sort")
	}
	if err != nil {
		log.Println("Error updating preferences:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, p)
}
