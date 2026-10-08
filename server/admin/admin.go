// Package admin holds the admin-gated endpoints (waitlist listing,
// reported-transaction review) plus the RequireAdmin middleware. Depends
// on server/auth for UserIDFromContext/IsAdminEmail; IsAdminEmail itself
// lives in server/auth (not here) because server/user also needs it and
// must not depend on this package.
package admin

import (
	"database/sql"
	"log"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type Service struct {
	DB *sql.DB
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
}

// RequireAdmin composes with requireAuth rather than replacing it - it
// reads the userID requireAuth already put in context, looks up that
// user's email, and only proceeds if it matches ADMIN_EMAIL. Routes are
// registered as app.Auth.RequireAuth(app.Admin.RequireAdmin(handler)).
func (s *Service) RequireAdmin(next echo.HandlerFunc) echo.HandlerFunc {
	return func(c *echo.Context) error {
		userID := auth.UserIDFromContext(c)
		var email string
		err := s.DB.QueryRow("SELECT email FROM users WHERE id=$1", userID).Scan(&email)
		if err != nil {
			if err != sql.ErrNoRows {
				log.Println("Error checking admin status:", err)
			}
			return c.JSON(403, "forbidden")
		}
		if !auth.IsAdminEmail(email) {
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

// ListWaitlist - GET /admin/waitlist - wrapped in requireAuth + requireAdmin (see main.go)
func (s *Service) ListWaitlist(c *echo.Context) error {
	rows, err := s.DB.Query("SELECT id, email, created_at FROM waitlist_emails ORDER BY created_at DESC")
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
	ID                uuid.UUID `json:"id"`
	ReporterEmail     string    `json:"reporter_email"`
	CounterpartyName  *string   `json:"counterparty_name"`
	Description       *string   `json:"description"`
	Category          *string   `json:"category"`
	Amount            *string   `json:"amount"`
	Currency          *string   `json:"currency"`
	Reason            string    `json:"reason"`
	Note              *string   `json:"note"`
	SuggestedTitle    *string   `json:"suggested_title"`
	SuggestedCategory *string   `json:"suggested_category"`
	CreatedAt         time.Time `json:"created_at"`
}

// ListReportedTransactions - GET /admin/reported-transactions - wrapped
// in requireAuth + requireAdmin. Lists every flagged transaction across
// every user (see server/expenses' ReportTransaction).
func (s *Service) ListReportedTransactions(c *echo.Context) error {
	rows, err := s.DB.Query(
		`SELECT r.id, u.email, r.counterparty_name, r.description, r.category, r.amount, r.currency,
		        r.reason, r.note, r.suggested_title, r.suggested_category, r.created_at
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
		if err := rows.Scan(
			&r.ID, &r.ReporterEmail, &r.CounterpartyName, &r.Description, &r.Category, &r.Amount, &r.Currency,
			&r.Reason, &r.Note, &r.SuggestedTitle, &r.SuggestedCategory, &r.CreatedAt,
		); err != nil {
			log.Println("Error scanning reported transaction:", err)
			continue
		}
		reports = append(reports, r)
	}
	return c.JSON(200, reports)
}

// DismissReportedTransaction - DELETE /admin/reported-transactions/:id -
// wrapped in requireAuth + requireAdmin. Dismisses a report once
// reviewed - the table had no delete path before this, since
// reportTransaction only ever inserted.
func (s *Service) DismissReportedTransaction(c *echo.Context) error {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid report id")
	}
	res, err := s.DB.Exec("DELETE FROM transaction_reports WHERE id=$1", id)
	if err != nil {
		log.Println("Error dismissing reported transaction:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "report not found")
	}
	return c.JSON(200, map[string]string{"status": "dismissed"})
}
