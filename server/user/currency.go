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

// Currencies is the one list of currencies a user may pick: every code the
// Settings select offers, and what PATCH /users/me/currency accepts. The
// frontend reads it from GET /currencies. Formatting needs no per-currency
// data - any ISO 4217 code renders through Intl.
var Currencies = []Currency{
	{"USD", "US dollar"}, {"EUR", "Euro"}, {"GBP", "Pound sterling"},
	{"PLN", "Polish zloty"}, {"CZK", "Czech koruna"}, {"HUF", "Hungarian forint"},
	{"RON", "Romanian leu"}, {"BGN", "Bulgarian lev"}, {"DKK", "Danish krone"},
	{"SEK", "Swedish krona"}, {"NOK", "Norwegian krone"}, {"ISK", "Icelandic krona"},
	{"CHF", "Swiss franc"}, {"RUB", "Russian ruble"}, {"UAH", "Ukrainian hryvnia"},
	{"TRY", "Turkish lira"}, {"KZT", "Kazakhstani tenge"}, {"GEL", "Georgian lari"},
	{"CAD", "Canadian dollar"}, {"AUD", "Australian dollar"}, {"NZD", "New Zealand dollar"},
	{"JPY", "Japanese yen"}, {"CNY", "Chinese yuan"}, {"INR", "Indian rupee"},
	{"BRL", "Brazilian real"}, {"MXN", "Mexican peso"}, {"ILS", "Israeli shekel"},
	{"AED", "UAE dirham"}, {"ZAR", "South African rand"}, {"SGD", "Singapore dollar"},
}

type Currency struct {
	Code string `json:"code"`
	Name string `json:"name"`
}

var AllowedCurrencies = func() map[string]bool {
	m := make(map[string]bool, len(Currencies))
	for _, c := range Currencies {
		m[c.Code] = true
	}
	return m
}()

// ListCurrencies - GET /currencies - public, static.
func (s *Service) ListCurrencies(c *echo.Context) error {
	return c.JSON(200, Currencies)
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
