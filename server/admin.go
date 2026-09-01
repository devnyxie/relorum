package main

import (
	"database/sql"
	"log"
	"os"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// isAdminEmail compares against ADMIN_EMAIL the same way INVITE_CODE gates
// signup (auth.go) - a single shared-secret env var, not a users.is_admin
// column, since this app has no broader role system yet. An unset env var
// means nobody is admin, mirroring INVITE_CODE's "unset disables" behavior.
func isAdminEmail(email string) bool {
	adminEmail := strings.TrimSpace(os.Getenv("ADMIN_EMAIL"))
	return adminEmail != "" && strings.EqualFold(strings.TrimSpace(email), adminEmail)
}

// requireAdmin composes with requireAuth rather than replacing it - it
// reads the userID requireAuth already put in context, looks up that
// user's email, and only proceeds if it matches ADMIN_EMAIL. Routes are
// registered as app.requireAuth(app.requireAdmin(app.handler)).
func (a *App) requireAdmin(next echo.HandlerFunc) echo.HandlerFunc {
	return func(c *echo.Context) error {
		userID := userIDFromContext(c)
		var email string
		err := a.DB.QueryRow("SELECT email FROM users WHERE id=$1", userID).Scan(&email)
		if err != nil {
			if err != sql.ErrNoRows {
				log.Println("Error checking admin status:", err)
			}
			return c.JSON(403, "forbidden")
		}
		if !isAdminEmail(email) {
			return c.JSON(403, "forbidden")
		}
		return next(c)
	}
}

type waitlistEntry struct {
	ID        uuid.UUID `json:"id"`
	Email     string    `json:"email"`
	CreatedAt time.Time `json:"created_at"`
}

// GET /admin/waitlist - wrapped in requireAuth + requireAdmin (see main.go)
func (a *App) listWaitlist(c *echo.Context) error {
	rows, err := a.DB.Query("SELECT id, email, created_at FROM waitlist_emails ORDER BY created_at DESC")
	if err != nil {
		log.Println("Error listing waitlist entries:", err)
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()

	entries := []waitlistEntry{}
	for rows.Next() {
		var e waitlistEntry
		if err := rows.Scan(&e.ID, &e.Email, &e.CreatedAt); err != nil {
			log.Println("Error scanning waitlist entry:", err)
			continue
		}
		entries = append(entries, e)
	}
	return c.JSON(200, entries)
}

type reportedTransaction struct {
	ID               uuid.UUID `json:"id"`
	ReporterEmail    string    `json:"reporter_email"`
	CounterpartyName *string   `json:"counterparty_name"`
	Description      *string   `json:"description"`
	Category         *string   `json:"category"`
	Amount           *string   `json:"amount"`
	Currency         *string   `json:"currency"`
	CreatedAt        time.Time `json:"created_at"`
}

// GET /admin/reported-transactions - wrapped in requireAuth + requireAdmin.
// Lists every flagged transaction across every user (see reportTransaction
// in expenses.go) - currently the only way this data was visible at all was
// the "reported" boolean on an individual transaction row.
func (a *App) listReportedTransactions(c *echo.Context) error {
	rows, err := a.DB.Query(
		`SELECT r.id, u.email, r.counterparty_name, r.description, r.category, r.amount, r.currency, r.created_at
		 FROM transaction_reports r
		 JOIN users u ON u.id = r.user_id
		 ORDER BY r.created_at DESC`,
	)
	if err != nil {
		log.Println("Error listing reported transactions:", err)
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()

	reports := []reportedTransaction{}
	for rows.Next() {
		var r reportedTransaction
		var counterparty, description, category, amount, currency sql.NullString
		if err := rows.Scan(&r.ID, &r.ReporterEmail, &counterparty, &description, &category, &amount, &currency, &r.CreatedAt); err != nil {
			log.Println("Error scanning reported transaction:", err)
			continue
		}
		if counterparty.Valid {
			r.CounterpartyName = &counterparty.String
		}
		if description.Valid {
			r.Description = &description.String
		}
		if category.Valid {
			r.Category = &category.String
		}
		if amount.Valid {
			r.Amount = &amount.String
		}
		if currency.Valid {
			r.Currency = &currency.String
		}
		reports = append(reports, r)
	}
	return c.JSON(200, reports)
}

// DELETE /admin/reported-transactions/:id - wrapped in requireAuth +
// requireAdmin. Dismisses a report once reviewed - the table had no delete
// path before this, since reportTransaction only ever inserted.
func (a *App) dismissReportedTransaction(c *echo.Context) error {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid report id")
	}
	res, err := a.DB.Exec("DELETE FROM transaction_reports WHERE id=$1", id)
	if err != nil {
		log.Println("Error dismissing reported transaction:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "report not found")
	}
	return c.JSON(200, map[string]string{"status": "dismissed"})
}
