package user

import (
	"database/sql"
	"errors"
	"log"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// A user's currency is the display currency for tracked-item prices and
// goals (there is no FX conversion). Bank rows carry their own currency, so
// once a bank is connected the two must agree: the bank's currency wins
// whenever it is unambiguous, and the user can't pick another one.

// AllowedCurrencies gates PATCH /users/me/currency against typos/garbage -
// just the currencies this app's bank sync supports plus USD/GBP, not an
// exhaustive ISO 4217 list. Mirrored by hand in the SQL of migration 00030.
var AllowedCurrencies = map[string]bool{
	"USD": true, "EUR": true, "GBP": true,
	"PLN": true, "CZK": true, "HUF": true, "RON": true, "DKK": true,
}

var errCurrencyLockedByBank = errors.New("currency is set by the connected bank")

// BankCurrency is the currency shared by every one of the user's bank
// accounts. ok is false when there is no account, the accounts disagree, or
// the currency isn't supported - the user's own choice stands in those cases.
func BankCurrency(db *sql.DB, userID uuid.UUID) (currency string, ok bool, err error) {
	var code sql.NullString
	var distinct int
	err = db.QueryRow(
		`SELECT MIN(ba.currency), COUNT(DISTINCT ba.currency)
		 FROM bank_accounts ba
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1`,
		userID,
	).Scan(&code, &distinct)
	if err != nil {
		return "", false, err
	}
	return code.String, distinct == 1 && AllowedCurrencies[code.String], nil
}

// AlignCurrencyWithBank applies the bank-wins rule; call it after the user's
// bank accounts change.
func AlignCurrencyWithBank(db *sql.DB, userID uuid.UUID) error {
	currency, ok, err := BankCurrency(db, userID)
	if err != nil || !ok {
		return err
	}
	_, err = db.Exec(`UPDATE users SET currency=$1 WHERE id=$2 AND currency<>$1`, currency, userID)
	return err
}

func (s *Service) setCurrency(userID uuid.UUID, currency string) error {
	if locked, ok, err := BankCurrency(s.DB, userID); err != nil {
		return err
	} else if ok && locked != currency {
		return errCurrencyLockedByBank
	}
	_, err := s.DB.Exec("UPDATE users SET currency=$1 WHERE id=$2", currency, userID)
	return err
}

type updateCurrencyRequest struct {
	Currency string `json:"currency"`
}

// UpdateCurrency - PATCH /users/me/currency - wrapped in requireAuth.
func (s *Service) UpdateCurrency(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	var req updateCurrencyRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if !AllowedCurrencies[req.Currency] {
		return c.JSON(400, "unsupported currency")
	}
	if err := s.setCurrency(userID, req.Currency); err != nil {
		if errors.Is(err, errCurrencyLockedByBank) {
			return c.JSON(409, err.Error())
		}
		log.Println("Error updating user currency:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]string{"currency": req.Currency})
}
