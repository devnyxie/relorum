package accounts

import (
	"database/sql"
	"errors"
	"math"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/notes"
	"github.com/devnyxie/relorum/refunds"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/labstack/echo/v5"
)

const (
	maxTitleLength = 80
	// How far back a transaction can be logged.
	maxBackdateYears = 10
)

var (
	errTxNotFound  = errors.New("transaction not found")
	errTxAmount    = errors.New("amount must be more than 0")
	errTxDate      = errors.New("date can't be in the future or more than 10 years ago")
	errTxTitle     = errors.New("title must be 1-80 characters")
	errTxDirection = errors.New("direction must be in or out")
	errTxCategory  = errors.New("unknown category")
)

// TransactionInput is a transaction logged by hand on a manual account.
type TransactionInput struct {
	AccountID uuid.UUID `json:"account_id"`
	// Direction is "out" (spent) or "in" (received).
	Direction string  `json:"direction"`
	Amount    float64 `json:"amount"`
	Date      string  `json:"date"`
	Title     string  `json:"title"`
	Category  *string `json:"category"`
	Note      string  `json:"note"`
}

type validTransaction struct {
	amount      float64
	creditDebit string
	date        time.Time
	title       string
	category    *string
	note        string
}

func (in TransactionInput) validate(today time.Time) (validTransaction, error) {
	var v validTransaction
	switch in.Direction {
	case "out":
		v.creditDebit = "DBIT"
	case "in":
		v.creditDebit = "CRDT"
	default:
		return v, errTxDirection
	}
	v.amount = math.Round(in.Amount*100) / 100
	if !(v.amount > 0) || v.amount > maxBalance {
		return v, errTxAmount
	}
	date, err := time.Parse(time.DateOnly, in.Date)
	if err != nil || date.After(today) || date.Before(today.AddDate(-maxBackdateYears, 0, 0)) {
		return v, errTxDate
	}
	v.date = date
	v.title = strings.Join(strings.Fields(in.Title), " ")
	if v.title == "" || utf8.RuneCountInString(v.title) > maxTitleLength {
		return v, errTxTitle
	}
	if in.Category != nil && *in.Category != "" {
		v.category = in.Category
	}
	if v.note, err = notes.Normalize(in.Note); err != nil {
		return v, err
	}
	return v, nil
}

// LogTransaction adds a transaction to the user's manual account.
func (s *Service) LogTransaction(userID uuid.UUID, in TransactionInput) (uuid.UUID, error) {
	v, err := in.validate(user.Today(s.DB, userID))
	if err != nil {
		return uuid.Nil, err
	}
	id := uuid.New()
	err = s.inManual(userID, in.AccountID, func(tx *sql.Tx) error {
		if err := insertLogged(tx, id, in.AccountID, v); err != nil {
			return err
		}
		return notes.Set(tx, userID, id, v.note)
	})
	return id, err
}

func insertLogged(tx *sql.Tx, id, accountID uuid.UUID, v validTransaction) error {
	_, err := tx.Exec(
		`INSERT INTO transactions (id, account_id, account_kind, booking_date, amount, currency, credit_debit,
		   counterparty_name, clean_merchant_name, title_source, category, category_source, created_at)
		 SELECT $1, a.id, 'manual', $3, $4, a.currency, $5, $6, $6, 'manual', $7::text,
		        CASE WHEN $7::text IS NOT NULL THEN 'manual' ELSE 'auto' END, now()
		 FROM accounts a WHERE a.id = $2`,
		id, accountID, v.date, v.amount, v.creditDebit, v.title, v.category,
	)
	return categoryError(err)
}

// EditTransaction replaces a logged transaction, which may move to another
// of the user's manual accounts.
func (s *Service) EditTransaction(userID, id uuid.UUID, in TransactionInput) error {
	v, err := in.validate(user.Today(s.DB, userID))
	if err != nil {
		return err
	}
	return s.inManual(userID, in.AccountID, func(tx *sql.Tx) error {
		res, err := tx.Exec(
			`UPDATE transactions t SET account_id = a.id, currency = a.currency, booking_date = $4, amount = $5,
			   credit_debit = $6, counterparty_name = $7, clean_merchant_name = $7, title_source = 'manual', category = $8::text,
			   category_source = CASE WHEN $8::text IS NOT NULL THEN 'manual' ELSE 'auto' END
			 FROM accounts a
			 WHERE a.id = $3 AND t.id = $1 AND t.account_kind = 'manual'
			   AND t.account_id IN (SELECT id FROM accounts WHERE user_id = $2)`,
			id, userID, in.AccountID, v.date, v.amount, v.creditDebit, v.title, v.category,
		)
		if err := categoryError(err); err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			return errTxNotFound
		}
		if err := refunds.DropStale(tx, id); err != nil {
			return err
		}
		return notes.Set(tx, userID, id, v.note)
	})
}

// DeleteTransaction removes a logged transaction; a bank's can't be.
func (s *Service) DeleteTransaction(userID, id uuid.UUID) error {
	res, err := s.DB.Exec(
		`DELETE FROM transactions WHERE id = $1 AND account_kind = 'manual'
		   AND account_id IN (SELECT id FROM accounts WHERE user_id = $2)`,
		id, userID,
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return errTxNotFound
	}
	return nil
}

func categoryError(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23503" && strings.Contains(pgErr.ConstraintName, "category") {
		return errTxCategory
	}
	return err
}

func transactionError(c *echo.Context, err error) error {
	switch {
	case errors.Is(err, errTxNotFound):
		return c.JSON(404, err.Error())
	case errors.Is(err, errTxAmount), errors.Is(err, errTxDate), errors.Is(err, errTxTitle),
		errors.Is(err, errTxDirection), errors.Is(err, errTxCategory), errors.Is(err, notes.ErrTooLong):
		return c.JSON(400, err.Error())
	}
	return errorResponse(c, err)
}

// CreateTransaction - POST /transactions - wrapped in requireAuth.
func (s *Service) CreateTransaction(c *echo.Context) error {
	var in TransactionInput
	if err := c.Bind(&in); err != nil {
		return c.JSON(400, "invalid request body")
	}
	id, err := s.LogTransaction(auth.UserIDFromContext(c), in)
	if err != nil {
		return transactionError(c, err)
	}
	return c.JSON(201, map[string]uuid.UUID{"id": id})
}

// UpdateTransaction - PUT /transactions/:id - wrapped in requireAuth.
func (s *Service) UpdateTransaction(c *echo.Context) error {
	id, ok := accountID(c)
	if !ok {
		return c.JSON(404, errTxNotFound.Error())
	}
	var in TransactionInput
	if err := c.Bind(&in); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if err := s.EditTransaction(auth.UserIDFromContext(c), id, in); err != nil {
		return transactionError(c, err)
	}
	return c.NoContent(204)
}

// DeleteLoggedTransaction - DELETE /transactions/:id - wrapped in
// requireAuth.
func (s *Service) DeleteLoggedTransaction(c *echo.Context) error {
	id, ok := accountID(c)
	if !ok {
		return c.JSON(404, errTxNotFound.Error())
	}
	if err := s.DeleteTransaction(auth.UserIDFromContext(c), id); err != nil {
		return transactionError(c, err)
	}
	return c.NoContent(204)
}
