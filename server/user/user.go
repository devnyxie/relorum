// Package user is the account domain: the User type, signup/login/logout/
// me, and profile settings (currency, country, categorization opt-in).
// Depends on server/auth for session primitives (CreateSession,
// SessionCookie, UserIDFromContext, IsAdminEmail) - never the other way
// around, which is what keeps auth<->user acyclic (auth has no notion of
// the User type at all).
package user

import (
	"database/sql"
	"log"

	"github.com/devnyxie/jinsei-loop/auth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type Service struct {
	DB   *sql.DB
	Auth *auth.Service
}

func NewService(db *sql.DB, authService *auth.Service) *Service {
	return &Service{DB: db, Auth: authService}
}

// AllowedCurrencies gates PATCH /users/me/currency against typos/garbage -
// deliberately just the currencies of countries this app's bank sync
// already supports (see PROFILE_COUNTRIES in settings-app.tsx) plus
// USD/GBP as common non-Erste-market defaults, not an exhaustive ISO 4217
// list. Also read directly by server/bank when defaulting a user's
// currency from a newly connected account.
var AllowedCurrencies = map[string]bool{
	"USD": true, "EUR": true, "GBP": true,
	"PLN": true, "CZK": true, "HUF": true, "RON": true, "DKK": true,
}

// AllowedCountries gates PATCH /users/me/country - the same list Settings'
// country picker offers (see PROFILE_COUNTRIES in settings-app.tsx), kept
// in sync by hand since there's no shared source of truth between the two
// codebases. Note countryTimezones in items.go doesn't cover "US" (spans
// several zones) - it's still a valid country choice here, just one that
// falls back to UTC for the roll-forward "today" computation. Also read
// directly by server/bank when defaulting a user's country from a newly
// connected account.
var AllowedCountries = map[string]bool{
	"US": true, "GB": true, "PL": true, "AT": true, "CZ": true,
	"SK": true, "RO": true, "HU": true, "HR": true, "DK": true,
}

// Savings config lives in its own table now (see server/savings,
// server/db/migrations/00006_savings_goals.sql) - a user can have several
// goals, so it's no longer a field on User, same as items aren't embedded
// here either. Fetch goals via GET /users/me/savings-goals.
type User struct {
	ID       uuid.UUID `json:"id"`
	Name     string    `json:"name"`
	Username string    `json:"username"`
	Email    string    `json:"email"`
	Currency string    `json:"currency"`
	// NOT NULL, defaults to "PL" for new users (see
	// server/db/migrations/00001_users.sql) - always present, never a real
	// "do we know yet" nil.
	Country                        string `json:"country"`
	ShareCategorizationCorrections bool   `json:"share_categorization_corrections"`
	IsAdmin                        bool   `json:"is_admin"`
}

func (s *Service) GetUser(c *echo.Context) error {
	id := c.Param("id")
	var u User
	err := s.DB.QueryRow(
		"SELECT id, name, username, email, currency, country, share_categorization_corrections FROM users WHERE id=$1",
		id,
	).Scan(&u.ID, &u.Name, &u.Username, &u.Email, &u.Currency, &u.Country, &u.ShareCategorizationCorrections)
	if err == sql.ErrNoRows {
		return c.JSON(404, "user not found")
	}
	if err != nil {
		log.Println("Error querying user:", err)
		return c.JSON(500, "Internal Server Error")
	}
	return c.JSON(200, u)
}

type updateCurrencyRequest struct {
	Currency string `json:"currency"`
}

// UpdateCurrency - PATCH /users/me/currency - wrapped in requireAuth (see
// main.go). Only touches the display currency used for tracked-item
// prices (see lib/jinsei.ts's formatPrice) - it's not a real conversion,
// bank transaction amounts stay in whatever currency the connected
// account actually reports (see server/bank).
func (s *Service) UpdateCurrency(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	var req updateCurrencyRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if !AllowedCurrencies[req.Currency] {
		return c.JSON(400, "unsupported currency")
	}
	if _, err := s.DB.Exec("UPDATE users SET currency=$1 WHERE id=$2", req.Currency, userID); err != nil {
		log.Println("Error updating user currency:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]string{"currency": req.Currency})
}

type updateCountryRequest struct {
	Country string `json:"country"`
}

// UpdateCountry - PATCH /users/me/country - wrapped in requireAuth (see
// main.go). Independent of currency (see the User struct comment - this
// used to be conflated into a single "Country" select that actually only
// ever touched currency). Also feeds server/items.go's userToday, which
// uses the stored country to compute "today" for fixed-cadence
// predicted_next roll-forward decisions - the server's own clock can't
// know a user's local calendar day on its own.
func (s *Service) UpdateCountry(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	var req updateCountryRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if !AllowedCountries[req.Country] {
		return c.JSON(400, "unsupported country")
	}
	if _, err := s.DB.Exec("UPDATE users SET country=$1 WHERE id=$2", req.Country, userID); err != nil {
		log.Println("Error updating user country:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]string{"country": req.Country})
}

type updateCategorizationOptInRequest struct {
	ShareCategorizationCorrections bool `json:"share_categorization_corrections"`
}

// UpdateCategorizationOptIn - PATCH /users/me/categorization-opt-in -
// wrapped in requireAuth (see main.go). Gates whether a manual category
// correction (see PATCH /bank/transactions/:id in server/expenses) also
// gets recorded into category_corrections for future review - it never
// affects whether the correction itself is saved to the user's own
// transaction.
func (s *Service) UpdateCategorizationOptIn(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	var req updateCategorizationOptInRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if _, err := s.DB.Exec(
		"UPDATE users SET share_categorization_corrections=$1 WHERE id=$2",
		req.ShareCategorizationCorrections, userID,
	); err != nil {
		log.Println("Error updating categorization opt-in:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]bool{"share_categorization_corrections": req.ShareCategorizationCorrections})
}
