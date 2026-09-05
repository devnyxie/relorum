// Package auth is pure session/cookie mechanics: creating and validating a
// session, the RequireAuth middleware, and reading the authenticated user
// id back out of an echo.Context. Deliberately has no notion of a User
// domain type - server/user (signup/login/logout/me, profile) depends on
// this package for session primitives, never the other way around, which
// is what keeps this package free of the auth<->user import cycle a
// naive split would otherwise create.
package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/devnyxie/jinsei-loop/config"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

const sessionCookieName = "jinsei_session"
const SessionDuration = 30 * 24 * time.Hour

// Service is the session store, backed by the sessions table.
type Service struct {
	DB *sql.DB
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
}

// CookieDomain is empty for local dev (host-only cookie, works over plain
// http://localhost) and ".jinseiloop.com" in production, so the cookie set
// by api.jinseiloop.com is also sent back on requests to jinseiloop.com.
func CookieDomain() string {
	return os.Getenv("COOKIE_DOMAIN")
}

func CookieSecure() bool {
	return strings.HasPrefix(config.APIPublicURL(), "https://")
}

func newSessionToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

// hashToken is what's actually stored in the sessions table - the cookie
// carries the raw token, so a read-only leak of the DB (e.g. a backup)
// doesn't hand over live bearer credentials directly.
func hashToken(token string) string {
	h := sha256.Sum256([]byte(token))
	return hex.EncodeToString(h[:])
}

// SessionCookie builds the *http.Cookie for a session token (or, with
// maxAge -1, the cookie that clears one on logout).
func SessionCookie(token string, maxAge int) *http.Cookie {
	return &http.Cookie{
		Name:     sessionCookieName,
		Value:    token,
		Path:     "/",
		Domain:   CookieDomain(),
		HttpOnly: true,
		Secure:   CookieSecure(),
		SameSite: http.SameSiteLaxMode,
		MaxAge:   maxAge,
	}
}

// CookieName is exposed so callers reading the cookie themselves (Logout)
// don't have to duplicate the constant.
func CookieName() string {
	return sessionCookieName
}

func (s *Service) CreateSession(userID uuid.UUID) (string, error) {
	token, err := newSessionToken()
	if err != nil {
		return "", err
	}
	now := time.Now().UTC()
	_, err = s.DB.Exec(
		"INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES ($1, $2, $3, $4)",
		hashToken(token), userID, now, now.Add(SessionDuration),
	)
	if err != nil {
		return "", err
	}
	return token, nil
}

// DeleteSession invalidates a session by its raw (unhashed) token - used
// by Logout.
func (s *Service) DeleteSession(token string) error {
	_, err := s.DB.Exec("DELETE FROM sessions WHERE token_hash=$1", hashToken(token))
	return err
}

// RequireAuth wraps a handler the same way the CORS middleware wraps the
// whole app, rather than using an echo.Group - main.go registers routes
// flatly, so this keeps that same style for the handful of routes that
// need a signed-in user.
func (s *Service) RequireAuth(next echo.HandlerFunc) echo.HandlerFunc {
	return func(c *echo.Context) error {
		cookie, err := c.Cookie(sessionCookieName)
		if err != nil || cookie.Value == "" {
			return c.JSON(401, "not signed in")
		}
		var userID uuid.UUID
		err = s.DB.QueryRow(
			"SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at > now()",
			hashToken(cookie.Value),
		).Scan(&userID)
		if err != nil {
			return c.JSON(401, "not signed in")
		}
		c.Set("userID", userID)
		return next(c)
	}
}

func UserIDFromContext(c *echo.Context) uuid.UUID {
	return c.Get("userID").(uuid.UUID)
}

// IsAdminEmail compares against ADMIN_EMAIL the same way INVITE_CODE gates
// signup (server/user) - a single shared-secret env var, not a
// users.is_admin column, since this app has no broader role system yet.
// An unset env var means nobody is admin, mirroring INVITE_CODE's "unset
// disables" behavior. Lives here (rather than server/admin, its original
// home) because server/user's Me/Signup/Login handlers also need it to
// compute User.IsAdmin, and server/user must not depend on server/admin
// while server/admin depends on this package for UserIDFromContext.
func IsAdminEmail(email string) bool {
	adminEmail := strings.TrimSpace(os.Getenv("ADMIN_EMAIL"))
	return adminEmail != "" && strings.EqualFold(strings.TrimSpace(email), adminEmail)
}
