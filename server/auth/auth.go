// Package auth is pure session/cookie mechanics: creating and validating a
// session, the RequireAuth middleware, and reading the authenticated user
// id back out of an echo.Context. Deliberately has no notion of a User
// domain type - server/user depends on this package for session
// primitives, never the reverse, keeping the two acyclic.
package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/devnyxie/relorum/config"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

const sessionCookieName = "session"
const SessionDuration = 30 * 24 * time.Hour

// Service is the session store, backed by the sessions table.
type Service struct {
	DB *sql.DB
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
}

// CookieDomain is empty for local dev (host-only cookie, works over plain
// http://localhost) and ".relorum.com" in production, so the cookie set
// by api.relorum.com is also sent back on requests to relorum.com.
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

// SessionAge is how long ago the request's own session was created - a
// sign-in this recent stands in for re-entering a password.
func (s *Service) SessionAge(c *echo.Context) (time.Duration, error) {
	_, age, err := s.CurrentSession(c)
	return age, err
}

// CurrentSession resolves the request's session outside RequireAuth (a
// top-level navigation like an OAuth start): its user and how old it is.
func (s *Service) CurrentSession(c *echo.Context) (uuid.UUID, time.Duration, error) {
	cookie, err := c.Cookie(sessionCookieName)
	if err != nil || cookie.Value == "" {
		return uuid.UUID{}, 0, errors.New("no session cookie")
	}
	var userID uuid.UUID
	var createdAt time.Time
	if err := s.DB.QueryRow(
		"SELECT user_id, created_at FROM sessions WHERE token_hash=$1 AND expires_at > now()", hashToken(cookie.Value),
	).Scan(&userID, &createdAt); err != nil {
		return uuid.UUID{}, 0, err
	}
	return userID, time.Since(createdAt), nil
}

// DeleteAllSessions signs the user out everywhere - after a password reset.
func (s *Service) DeleteAllSessions(userID uuid.UUID) error {
	_, err := s.DB.Exec("DELETE FROM sessions WHERE user_id=$1", userID)
	return err
}

// DeleteOtherSessions signs the user out everywhere but this request's
// session - after a password change.
func (s *Service) DeleteOtherSessions(c *echo.Context, userID uuid.UUID) error {
	keep := ""
	if cookie, err := c.Cookie(sessionCookieName); err == nil {
		keep = hashToken(cookie.Value)
	}
	_, err := s.DB.Exec("DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2", userID, keep)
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

// IsAdminEmail compares against ADMIN_EMAIL - a single shared-secret env
// var, not a users.is_admin column, since there's no broader role system
// yet. Lives here rather than server/admin because server/user's Me/
// Signup/Login also need it, and user must not depend on admin.
func IsAdminEmail(email string) bool {
	adminEmail := strings.TrimSpace(os.Getenv("ADMIN_EMAIL"))
	return adminEmail != "" && strings.EqualFold(strings.TrimSpace(email), adminEmail)
}
