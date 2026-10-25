// Package user is the account domain: the User type, signup/login/logout/
// me, and profile settings (primary currency, country, categorization opt-in).
// Depends on server/auth for session primitives (CreateSession,
// SessionCookie, UserIDFromContext, IsAdminEmail) - never the other way
// around, which is what keeps auth<->user acyclic (auth has no notion of
// the User type at all).
package user

import (
	"database/sql"
	"log"
	"regexp"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/mail"
	"github.com/devnyxie/relorum/oauth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type Service struct {
	DB    *sql.DB
	Auth  *auth.Service
	OAuth *oauth.Service
	// Google and GitHub are nil when their respective client id/secret
	// env vars aren't set - {Google,GitHub}Start/Callback (server/user/
	// oauth.go) 503 in that case, same pattern as server/bank's EB client.
	Google *oauth.GoogleClient
	GitHub *oauth.GitHubClient
	// Delivers verification and recovery codes (server/user/email_codes.go).
	Mail mail.Mailer
}

func NewService(db *sql.DB, authService *auth.Service, oauthService *oauth.Service, google *oauth.GoogleClient, github *oauth.GitHubClient, mailer mail.Mailer) *Service {
	return &Service{DB: db, Auth: authService, OAuth: oauthService, Google: google, GitHub: github, Mail: mailer}
}

// AllowedCountries gates PATCH /users/me/country - the countries Settings'
// picker offers (Enable Banking's coverage plus US), kept in sync by hand.
// A country only picks which banks the connect screen lists first; it never
// drives time or currency.
var AllowedCountries = map[string]bool{
	"US": true, "GB": true, "AT": true, "BE": true, "BG": true, "HR": true, "CY": true,
	"CZ": true, "DK": true, "EE": true, "FI": true, "FR": true, "DE": true, "GR": true,
	"HU": true, "IS": true, "IE": true, "IT": true, "LV": true, "LI": true, "LT": true,
	"LU": true, "MT": true, "NL": true, "NO": true, "PL": true, "PT": true, "RO": true,
	"SK": true, "SI": true, "ES": true, "SE": true,
}

// Savings config lives in its own table (server/savings) - a user can
// have several goals, so it's not a field here. Fetch via
// GET /users/me/savings-goals.
type User struct {
	ID        uuid.UUID `json:"id"`
	FirstName string    `json:"first_name"`
	LastName  string    `json:"last_name"`
	Username  string    `json:"username"`
	Email     string    `json:"email"`
	// PrimaryCurrency is the one totals add up in (see currency.go).
	PrimaryCurrency string `json:"primary_currency"`
	// NOT NULL, defaults to "PL" for new users (see
	// server/db/migrations/00001_users.sql) - always present, never a real
	// "do we know yet" nil.
	Country                        string `json:"country"`
	Timezone                       string `json:"timezone"`
	ShareCategorizationCorrections bool   `json:"share_categorization_corrections"`
	ShowExpensesOverview           bool   `json:"show_expenses_overview"`
	IsAdmin                        bool   `json:"is_admin"`
	// The release whose notes were last dismissed (see lib/changelog.ts).
	LastSeenVersion *string `json:"last_seen_version"`
	// nil until the setup wizard is finished or skipped.
	SetupCompletedAt *time.Time `json:"setup_completed_at"`
	CreatedAt        time.Time  `json:"created_at"`
}

func (s *Service) GetUser(c *echo.Context) error {
	id := c.Param("id")
	var u User
	err := s.DB.QueryRow("SELECT "+userColumns+" FROM users WHERE id=$1", id).Scan(u.scanTargets()...)
	if err == sql.ErrNoRows {
		return c.JSON(404, "user not found")
	}
	if err != nil {
		log.Println("Error querying user:", err)
		return c.JSON(500, "Internal Server Error")
	}
	return c.JSON(200, u)
}

const userColumns = "id, first_name, last_name, username, email, primary_currency, country, timezone, share_categorization_corrections, show_expenses_overview, last_seen_version, setup_completed_at, created_at"

func (u *User) scanTargets() []any {
	return []any{&u.ID, &u.FirstName, &u.LastName, &u.Username, &u.Email, &u.PrimaryCurrency, &u.Country, &u.Timezone, &u.ShareCategorizationCorrections, &u.ShowExpensesOverview, &u.LastSeenVersion, &u.SetupCompletedAt, &u.CreatedAt}
}

var releaseVersionPattern = regexp.MustCompile(`^[0-9]+\.[0-9]+\.[0-9]+$`)

// UpdateLastSeenVersion - PATCH /users/me/last-seen-version - wrapped in
// requireAuth. Records that the user dismissed a release's notes.
func (s *Service) UpdateLastSeenVersion(c *echo.Context) error {
	var req struct {
		Version string `json:"version"`
	}
	if err := c.Bind(&req); err != nil || !releaseVersionPattern.MatchString(req.Version) {
		return c.JSON(400, "a version like 1.2.3 is required")
	}
	if _, err := s.DB.Exec(`UPDATE users SET last_seen_version=$1 WHERE id=$2`, req.Version, auth.UserIDFromContext(c)); err != nil {
		log.Println("Error updating last seen version:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]string{"version": req.Version})
}

const maxFlexibleCushion = 10_000_000

type updateFlexibleCushionRequest struct {
	// Amount nil switches the Flexible widget back to its automatic cushion.
	Amount *float64 `json:"amount"`
}

// UpdateFlexibleCushion - PATCH /users/me/flexible-cushion - wrapped in
// requireAuth. The amount the Flexible widget keeps back from the user's
// lowest balance; null means automatic.
func (s *Service) UpdateFlexibleCushion(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	var req updateFlexibleCushionRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if req.Amount != nil && (*req.Amount < 0 || *req.Amount > maxFlexibleCushion) {
		return c.JSON(400, "invalid cushion amount")
	}
	// A set amount is in the primary currency the user sees it in, and
	// keeps that currency from then on.
	query := `DELETE FROM flexible_cushions WHERE user_id=$1`
	args := []any{userID}
	if req.Amount != nil {
		query = `INSERT INTO flexible_cushions (user_id, amount, currency) SELECT id, $2, primary_currency FROM users WHERE id=$1
		         ON CONFLICT (user_id) DO UPDATE SET amount=EXCLUDED.amount, currency=EXCLUDED.currency`
		args = append(args, *req.Amount)
	}
	if _, err := s.DB.Exec(query, args...); err != nil {
		log.Println("Error updating flexible cushion:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]*float64{"amount": req.Amount})
}

type updateCountryRequest struct {
	Country string `json:"country"`
}

// UpdateCountry - PATCH /users/me/country - wrapped in requireAuth.
// Independent of currency (used to be conflated into one "Country" select
// that actually only touched currency). Also feeds items.go's userToday
// for fixed-cadence predicted_next roll-forward.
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
// wrapped in requireAuth. Gates whether a manual category correction also
// gets recorded into category_corrections for review - never affects
// whether the correction itself saves.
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
