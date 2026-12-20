// Package notes holds the user's free-text note on a transaction, bank or
// logged by hand.
package notes

import (
	"database/sql"
	"errors"
	"strings"
	"unicode/utf8"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

const MaxLength = 1000

var (
	ErrTooLong  = errors.New("note must be at most 1000 characters")
	ErrNotFound = errors.New("transaction not found")
)

type execer interface {
	Exec(query string, args ...any) (sql.Result, error)
}

// Normalize trims a note; "" means none.
func Normalize(body string) (string, error) {
	body = strings.TrimSpace(body)
	if utf8.RuneCountInString(body) > MaxLength {
		return "", ErrTooLong
	}
	return body, nil
}

// Set writes the note on one of the user's transactions; an empty note
// removes it. db may be a *sql.Tx, so a note saves with its transaction.
func Set(db execer, userID, txID uuid.UUID, body string) error {
	body, err := Normalize(body)
	if err != nil {
		return err
	}
	if body == "" {
		_, err := db.Exec(
			`DELETE FROM transaction_notes n USING transactions t, accounts a
			 WHERE n.transaction_id = $1 AND t.id = n.transaction_id AND a.id = t.account_id AND a.user_id = $2`,
			txID, userID,
		)
		return err
	}
	res, err := db.Exec(
		`INSERT INTO transaction_notes (transaction_id, body)
		 SELECT t.id, $3 FROM transactions t JOIN accounts a ON a.id = t.account_id
		 WHERE t.id = $1 AND a.user_id = $2
		 ON CONFLICT (transaction_id) DO UPDATE SET body = EXCLUDED.body, updated_at = now()`,
		txID, userID, body,
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

type Service struct {
	DB *sql.DB
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
}

// PutNote - PUT /transactions/:id/note - wrapped in requireAuth.
func (s *Service) PutNote(c *echo.Context) error {
	txID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(404, ErrNotFound.Error())
	}
	var req struct {
		Note string `json:"note"`
	}
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	switch err := Set(s.DB, auth.UserIDFromContext(c), txID, req.Note); {
	case errors.Is(err, ErrNotFound):
		return c.JSON(404, err.Error())
	case errors.Is(err, ErrTooLong):
		return c.JSON(400, err.Error())
	case err != nil:
		return c.JSON(500, "internal server error")
	}
	return c.NoContent(204)
}
