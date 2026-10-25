// Package accounts is where the user keeps money: every bank account Relorum
// syncs (read-only here - the bank owns it) and the manual ones the user adds
// for cash or a bank Relorum can't reach, whose balance they state themselves.
package accounts

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/balance"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/moneyfmt"
	"github.com/devnyxie/relorum/scope"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

const (
	maxNameLength = 40
	maxBalance    = 10_000_000_000
)

type Service struct {
	DB *sql.DB
	FX *fx.Service
}

func NewService(db *sql.DB, fxSvc *fx.Service) *Service {
	return &Service{DB: db, FX: fxSvc}
}

type Account struct {
	ID   uuid.UUID `json:"id"`
	Kind string    `json:"kind"`
	Name string    `json:"name"`
	// Bank is the connection's name; nil for a manual account.
	Bank *string `json:"bank"`
	// NumberTail is the account number's last four digits, to tell a
	// bank's accounts apart; nil when the bank sent none.
	NumberTail *string `json:"numberTail"`
	Currency   string  `json:"currency"`
	// PrimaryRate converts Currency to the primary currency at today's
	// rate; nil when no rate covers it.
	PrimaryRate *float64 `json:"primaryRate"`
	// Balance is in Currency; nil when nothing reports one yet.
	Balance *string `json:"balance"`
	// SetAside is what open goals hold on it, in Currency.
	SetAside string `json:"setAside"`
	// Excluded: no exchange rate covers Currency, so it's left out of totals.
	Excluded bool `json:"excluded"`
}

// List is every account that counts toward the user's money: connected
// banks' and manual ones, oldest first.
func (s *Service) List(ctx context.Context, userID uuid.UUID) ([]Account, error) {
	sc, err := scope.All(s.DB, userID)
	if err != nil {
		return nil, err
	}
	balances, err := balance.ByAccount(s.DB, sc)
	if err != nil {
		return nil, err
	}
	held, err := balance.SetAsideByAccount(s.DB, sc)
	if err != nil {
		return nil, err
	}
	today := user.Today(s.DB, userID)
	rates, err := s.FX.LoadTable(ctx, today, today, sc.Currencies())
	if err != nil {
		return nil, err
	}
	excluded := map[uuid.UUID]bool{}
	for _, a := range sc.Excluded {
		excluded[a.ID] = true
	}

	rows, err := s.DB.Query(
		`SELECT a.id, a.kind, COALESCE(a.name, ''), COALESCE(bc.custom_name, bc.aspsp_name), a.currency,
		        NULLIF(right(regexp_replace(COALESCE(a.iban, ''), '\s', '', 'g'), 4), '')
		 FROM accounts a
		 LEFT JOIN bank_connections bc ON bc.id = a.connection_id
		 WHERE a.user_id = $1 AND (a.kind = 'manual' OR bc.id IS NOT NULL)
		 ORDER BY a.kind = 'manual', a.created_at, a.id`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Account{}
	for rows.Next() {
		var a Account
		var bank sql.NullString
		var tail sql.NullString
		if err := rows.Scan(&a.ID, &a.Kind, &a.Name, &bank, &a.Currency, &tail); err != nil {
			return nil, err
		}
		if bank.Valid {
			a.Bank = &bank.String
		}
		if tail.Valid {
			a.NumberTail = &tail.String
		}
		if rate, ok := rates.Rate(a.Currency, sc.Primary, today); ok {
			a.PrimaryRate = &rate
		}
		if v, ok := balances[a.ID]; ok {
			formatted := moneyfmt.FormatAmount(v)
			a.Balance = &formatted
		}
		a.SetAside = moneyfmt.FormatAmount(held[a.ID])
		a.Excluded = excluded[a.ID]
		out = append(out, a)
	}
	return out, rows.Err()
}

var (
	errNotFound  = errors.New("account not found")
	errNotManual = errors.New("a bank account is kept by its bank")
	errName      = errors.New("name must be 1-40 characters")
	errCurrency  = errors.New("unsupported currency")
	errAmount    = errors.New("balance is out of range")
	errBacksGoal = errors.New("money for a goal is set aside on this account - move it first")
)

func cleanName(raw string) (string, error) {
	name := strings.TrimSpace(raw)
	if name == "" || utf8.RuneCountInString(name) > maxNameLength {
		return "", errName
	}
	return name, nil
}

func checkAmount(amount float64) error {
	if amount < 0 || amount > maxBalance {
		return errAmount
	}
	return nil
}

// manual locks the user's manual account id for the rest of tx.
func manual(tx *sql.Tx, userID, id uuid.UUID) error {
	var kind string
	err := tx.QueryRow(`SELECT kind FROM accounts WHERE id=$1 AND user_id=$2 FOR UPDATE`, id, userID).Scan(&kind)
	if errors.Is(err, sql.ErrNoRows) {
		return errNotFound
	}
	if err != nil {
		return err
	}
	if kind != "manual" {
		return errNotManual
	}
	return nil
}

func stateBalance(tx *sql.Tx, id uuid.UUID, amount float64, on time.Time) error {
	_, err := tx.Exec(
		`INSERT INTO account_balance_entries (account_id, recorded_on, amount) VALUES ($1, $2, $3)
		 ON CONFLICT (account_id, recorded_on) DO UPDATE SET amount = EXCLUDED.amount, created_at = now()`,
		id, on, amount,
	)
	return err
}

// Create adds a manual account holding amount today.
func (s *Service) Create(userID uuid.UUID, rawName, currency string, amount float64) (uuid.UUID, error) {
	name, err := cleanName(rawName)
	if err != nil {
		return uuid.Nil, err
	}
	if err := checkAmount(amount); err != nil {
		return uuid.Nil, err
	}
	selectable, err := fx.Selectable(s.DB, currency)
	if err != nil {
		return uuid.Nil, err
	}
	if !selectable {
		return uuid.Nil, errCurrency
	}
	tx, err := s.DB.Begin()
	if err != nil {
		return uuid.Nil, err
	}
	defer tx.Rollback()
	id := uuid.New()
	if _, err := tx.Exec(
		`INSERT INTO accounts (kind, id, user_id, name, currency, created_at) VALUES ('manual', $1, $2, $3, $4, now())`,
		id, userID, name, currency,
	); err != nil {
		return uuid.Nil, err
	}
	if err := stateBalance(tx, id, amount, user.Today(s.DB, userID)); err != nil {
		return uuid.Nil, err
	}
	return id, tx.Commit()
}

func (s *Service) Rename(userID, id uuid.UUID, rawName string) error {
	name, err := cleanName(rawName)
	if err != nil {
		return err
	}
	return s.inManual(userID, id, func(tx *sql.Tx) error {
		_, err := tx.Exec(`UPDATE accounts SET name=$1 WHERE id=$2`, name, id)
		return err
	})
}

// SetBalance states the manual account's balance as of today.
func (s *Service) SetBalance(userID, id uuid.UUID, amount float64) error {
	if err := checkAmount(amount); err != nil {
		return err
	}
	today := user.Today(s.DB, userID)
	return s.inManual(userID, id, func(tx *sql.Tx) error {
		return stateBalance(tx, id, amount, today)
	})
}

// Delete removes a manual account, unless a goal's money or auto-save is on
// it: that would silently drop what the goal holds.
func (s *Service) Delete(userID, id uuid.UUID) error {
	return s.inManual(userID, id, func(tx *sql.Tx) error {
		var backs bool
		if err := tx.QueryRow(
			`SELECT EXISTS(SELECT 1 FROM goal_contributions WHERE account_id=$1)
			     OR EXISTS(SELECT 1 FROM goal_schedules WHERE account_id=$1)`, id,
		).Scan(&backs); err != nil {
			return err
		}
		if backs {
			return errBacksGoal
		}
		_, err := tx.Exec(`DELETE FROM accounts WHERE id=$1`, id)
		return err
	})
}

func (s *Service) inManual(userID, id uuid.UUID, do func(*sql.Tx) error) error {
	tx, err := s.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := manual(tx, userID, id); err != nil {
		return err
	}
	if err := do(tx); err != nil {
		return err
	}
	return tx.Commit()
}

// BalanceEntry is a manual account's balance as stated on a day.
type BalanceEntry struct {
	Date   string `json:"date"`
	Amount string `json:"amount"`
}

// Balances is every balance the user stated for a manual account, newest
// first - its history.
func (s *Service) Balances(userID, id uuid.UUID) ([]BalanceEntry, error) {
	var kind string
	err := s.DB.QueryRow(`SELECT kind FROM accounts WHERE id=$1 AND user_id=$2`, id, userID).Scan(&kind)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	if kind != "manual" {
		return nil, errNotManual
	}
	rows, err := s.DB.Query(
		`SELECT recorded_on, amount FROM account_balance_entries WHERE account_id=$1 ORDER BY recorded_on DESC`, id,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []BalanceEntry{}
	for rows.Next() {
		var day time.Time
		var amount float64
		if err := rows.Scan(&day, &amount); err != nil {
			return nil, err
		}
		out = append(out, BalanceEntry{Date: day.Format("2006-01-02"), Amount: moneyfmt.FormatAmount(amount)})
	}
	return out, rows.Err()
}

func errorResponse(c *echo.Context, err error) error {
	switch {
	case errors.Is(err, errNotFound):
		return c.JSON(404, err.Error())
	case errors.Is(err, errNotManual), errors.Is(err, errName), errors.Is(err, errCurrency), errors.Is(err, errAmount):
		return c.JSON(400, err.Error())
	case errors.Is(err, errBacksGoal):
		return c.JSON(409, err.Error())
	default:
		log.Println("Error changing account:", err)
		return c.JSON(500, "internal server error")
	}
}

func (s *Service) respondList(c *echo.Context, userID uuid.UUID) error {
	list, err := s.List(c.Request().Context(), userID)
	if err != nil {
		log.Println("Error listing accounts:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, list)
}

func accountID(c *echo.Context) (uuid.UUID, bool) {
	id, err := uuid.Parse(c.Param("id"))
	return id, err == nil
}

// GetAccounts - GET /users/me/accounts - wrapped in requireAuth.
func (s *Service) GetAccounts(c *echo.Context) error {
	return s.respondList(c, auth.UserIDFromContext(c))
}

// CreateAccount - POST /users/me/accounts - wrapped in requireAuth. A manual
// account; responds with every account.
func (s *Service) CreateAccount(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	var req struct {
		Name     string   `json:"name"`
		Currency string   `json:"currency"`
		Balance  *float64 `json:"balance"`
	}
	if err := c.Bind(&req); err != nil || req.Balance == nil {
		return c.JSON(400, "name, currency and balance are required")
	}
	if _, err := s.Create(userID, req.Name, req.Currency, *req.Balance); err != nil {
		return errorResponse(c, err)
	}
	return s.respondList(c, userID)
}

// UpdateAccount - PATCH /users/me/accounts/:id - wrapped in requireAuth.
// Renames a manual account.
func (s *Service) UpdateAccount(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	id, ok := accountID(c)
	if !ok {
		return c.JSON(400, "invalid account id")
	}
	var req struct {
		Name string `json:"name"`
	}
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if err := s.Rename(userID, id, req.Name); err != nil {
		return errorResponse(c, err)
	}
	return s.respondList(c, userID)
}

// SetAccountBalance - PUT /users/me/accounts/:id/balance - wrapped in
// requireAuth.
func (s *Service) SetAccountBalance(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	id, ok := accountID(c)
	if !ok {
		return c.JSON(400, "invalid account id")
	}
	var req struct {
		Balance *float64 `json:"balance"`
	}
	if err := c.Bind(&req); err != nil || req.Balance == nil {
		return c.JSON(400, "balance is required")
	}
	if err := s.SetBalance(userID, id, *req.Balance); err != nil {
		return errorResponse(c, err)
	}
	return s.respondList(c, userID)
}

// DeleteAccount - DELETE /users/me/accounts/:id - wrapped in requireAuth.
// Only a manual account; a bank's goes with disconnecting it.
func (s *Service) DeleteAccount(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	id, ok := accountID(c)
	if !ok {
		return c.JSON(400, "invalid account id")
	}
	if err := s.Delete(userID, id); err != nil {
		return errorResponse(c, err)
	}
	return s.respondList(c, userID)
}

// GetAccountBalances - GET /users/me/accounts/:id/balances - wrapped in
// requireAuth. A manual account's stated balances, newest first.
func (s *Service) GetAccountBalances(c *echo.Context) error {
	id, ok := accountID(c)
	if !ok {
		return c.JSON(400, "invalid account id")
	}
	entries, err := s.Balances(auth.UserIDFromContext(c), id)
	if err != nil {
		return errorResponse(c, err)
	}
	return c.JSON(200, entries)
}
