// Package admin holds the owner-only reported-transaction review.
package admin

import (
	"database/sql"
	"log"
	"time"

	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type Service struct {
	DB *sql.DB
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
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
