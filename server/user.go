package main

import (
	"database/sql"
	"log"

	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// allowedCurrencies gates PATCH /users/me/currency against typos/garbage -
// deliberately just the currencies of countries this app's bank sync
// already supports (see PROFILE_COUNTRIES in settings-app.tsx) plus
// USD/GBP as common non-Erste-market defaults, not an exhaustive ISO 4217
// list.
var allowedCurrencies = map[string]bool{
	"USD": true, "EUR": true, "GBP": true,
	"PLN": true, "CZK": true, "HUF": true, "RON": true, "DKK": true,
}

// allowedCountries gates PATCH /users/me/country - the same list Settings'
// country picker offers (see PROFILE_COUNTRIES in settings-app.tsx), kept
// in sync by hand since there's no shared source of truth between the two
// codebases. Note countryTimezones in items.go doesn't cover "US" (spans
// several zones) - it's still a valid country choice here, just one that
// falls back to UTC for the roll-forward "today" computation.
var allowedCountries = map[string]bool{
	"US": true, "GB": true, "PL": true, "AT": true, "CZ": true,
	"SK": true, "RO": true, "HU": true, "HR": true, "DK": true,
}

// type CreateUserRequest struct {
//     Name  string `json:"name"`
//     Email string `json:"email"`
//     Age   int    `json:"age"`
// }

// func handler(w http.ResponseWriter, r *http.Request) {
//     var req CreateUserRequest

//     decoder := json.NewDecoder(r.Body)
//     decoder.DisallowUnknownFields() // optional: reject unexpected fields
//     if err := decoder.Decode(&req); err != nil {
//         http.Error(w, "invalid JSON body", http.StatusBadRequest)
//         return
//     }

//     fmt.Printf("%+v\n", req)
// }

// Savings config lives in its own table now (see server/savings_goals.go,
// server/db/migrations/00017_savings_goals.sql) - a user can have several
// goals, so it's no longer a field on User, same as items aren't embedded
// here either. Fetch goals via GET /users/me/savings-goals.
type User struct {
	ID                             uuid.UUID `json:"id"`
	Name                           string    `json:"name"`
	Username                       string    `json:"username"`
	Email                          string    `json:"email"`
	Currency                       string    `json:"currency"`
	// Unset until the user picks one in Settings or a bank connection
	// defaults it - unlike Currency, there's no DB-level default, so this
	// is a real "do we know yet" nil rather than always being present.
	Country                        *string `json:"country,omitempty"`
	ShareCategorizationCorrections bool    `json:"share_categorization_corrections"`
	IsAdmin                        bool    `json:"is_admin"`
}

func (a *App) getUser(c *echo.Context) error {
	id := c.Param("id")
	var user User
	var country sql.NullString
	err := a.DB.QueryRow(
		"SELECT id, name, username, email, currency, country, share_categorization_corrections FROM users WHERE id=$1",
		id,
	).Scan(&user.ID, &user.Name, &user.Username, &user.Email, &user.Currency, &country, &user.ShareCategorizationCorrections)
	if err == sql.ErrNoRows {
		return c.JSON(404, "user not found")
	}
	if err != nil {
		log.Println("Error querying user:", err)
		return c.JSON(500, "Internal Server Error")
	}
	user.Country = nullStringPtr(country)
	return c.JSON(200, user)
}

type updateCurrencyRequest struct {
	Currency string `json:"currency"`
}

// PATCH /users/me/currency - wrapped in requireAuth (see main.go). Only
// touches the display currency used for tracked-item prices (see
// lib/jinsei.ts's formatPrice) - it's not a real conversion, bank
// transaction amounts stay in whatever currency the connected account
// actually reports (see server/bank.go).
func (a *App) updateCurrency(c *echo.Context) error {
	userID := userIDFromContext(c)
	var req updateCurrencyRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if !allowedCurrencies[req.Currency] {
		return c.JSON(400, "unsupported currency")
	}
	if _, err := a.DB.Exec("UPDATE users SET currency=$1 WHERE id=$2", req.Currency, userID); err != nil {
		log.Println("Error updating user currency:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]string{"currency": req.Currency})
}

type updateCountryRequest struct {
	Country string `json:"country"`
}

// PATCH /users/me/country - wrapped in requireAuth (see main.go).
// Independent of currency (see the User struct comment - this used to be
// conflated into a single "Country" select that actually only ever touched
// currency). Also feeds server/items.go's userToday, which uses the stored
// country to compute "today" for fixed-cadence predicted_next roll-forward
// decisions - the server's own clock can't know a user's local calendar
// day on its own.
func (a *App) updateCountry(c *echo.Context) error {
	userID := userIDFromContext(c)
	var req updateCountryRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if !allowedCountries[req.Country] {
		return c.JSON(400, "unsupported country")
	}
	if _, err := a.DB.Exec("UPDATE users SET country=$1 WHERE id=$2", req.Country, userID); err != nil {
		log.Println("Error updating user country:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]string{"country": req.Country})
}

type updateCategorizationOptInRequest struct {
	ShareCategorizationCorrections bool `json:"share_categorization_corrections"`
}

// PATCH /users/me/categorization-opt-in - wrapped in requireAuth (see
// main.go). Gates whether a manual category correction (see
// PATCH /bank/transactions/:id in server/expenses.go) also gets recorded
// into category_corrections for future review - it never affects whether
// the correction itself is saved to the user's own transaction.
func (a *App) updateCategorizationOptIn(c *echo.Context) error {
	userID := userIDFromContext(c)
	var req updateCategorizationOptInRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if _, err := a.DB.Exec(
		"UPDATE users SET share_categorization_corrections=$1 WHERE id=$2",
		req.ShareCategorizationCorrections, userID,
	); err != nil {
		log.Println("Error updating categorization opt-in:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]bool{"share_categorization_corrections": req.ShareCategorizationCorrections})
}
