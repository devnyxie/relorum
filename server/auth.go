package main

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/labstack/echo/v5"
	"golang.org/x/crypto/bcrypt"
)

const sessionCookieName = "jinsei_session"
const sessionDuration = 30 * 24 * time.Hour
const minPasswordLength = 8

// cookieDomain is empty for local dev (host-only cookie, works over plain
// http://localhost) and ".jinseiloop.com" in production, so the cookie set
// by api.jinseiloop.com is also sent back on requests to jinseiloop.com.
func cookieDomain() string {
	return os.Getenv("COOKIE_DOMAIN")
}

func cookieSecure() bool {
	return strings.HasPrefix(apiPublicURL(), "https://")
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

func sessionCookie(token string, maxAge int) *http.Cookie {
	return &http.Cookie{
		Name:     sessionCookieName,
		Value:    token,
		Path:     "/",
		Domain:   cookieDomain(),
		HttpOnly: true,
		Secure:   cookieSecure(),
		SameSite: http.SameSiteLaxMode,
		MaxAge:   maxAge,
	}
}

func (a *App) createSession(userID uuid.UUID) (string, error) {
	token, err := newSessionToken()
	if err != nil {
		return "", err
	}
	now := time.Now().UTC()
	_, err = a.DB.Exec(
		"INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES ($1, $2, $3, $4)",
		hashToken(token), userID, now, now.Add(sessionDuration),
	)
	if err != nil {
		return "", err
	}
	return token, nil
}

// requireAuth wraps a handler the same way the CORS middleware wraps the
// whole app, rather than using an echo.Group - main.go registers routes
// flatly, so this keeps that same style for the handful of routes that
// need a signed-in user.
func (a *App) requireAuth(next echo.HandlerFunc) echo.HandlerFunc {
	return func(c *echo.Context) error {
		cookie, err := c.Cookie(sessionCookieName)
		if err != nil || cookie.Value == "" {
			return c.JSON(401, "not signed in")
		}
		var userID uuid.UUID
		err = a.DB.QueryRow(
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

func userIDFromContext(c *echo.Context) uuid.UUID {
	return c.Get("userID").(uuid.UUID)
}

// deriveUsername turns an email local-part into a username - username has
// no user-facing purpose today (it's an existing NOT NULL column nothing
// displays), so it's derived rather than collected at signup.
func deriveUsername(email string) string {
	local := email
	if i := strings.Index(email, "@"); i >= 0 {
		local = email[:i]
	}
	var b strings.Builder
	for _, r := range local {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9':
			b.WriteRune(r)
		case r >= 'A' && r <= 'Z':
			b.WriteRune(r + 32)
		}
	}
	if b.Len() == 0 {
		return "user"
	}
	return b.String()
}

func randomSuffix() (string, error) {
	b := make([]byte, 4)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

type signupRequest struct {
	Name       string `json:"name"`
	Email      string `json:"email"`
	Password   string `json:"password"`
	InviteCode string `json:"invite_code"`
}

func (a *App) signup(c *echo.Context) error {
	var req signupRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}

	inviteCode := os.Getenv("INVITE_CODE")
	if inviteCode == "" || req.InviteCode != inviteCode {
		return c.JSON(403, "invalid invite code")
	}

	req.Name = strings.TrimSpace(req.Name)
	email := strings.ToLower(strings.TrimSpace(req.Email))
	if req.Name == "" || email == "" || !strings.Contains(email, "@") {
		return c.JSON(400, "a name and a valid email are required")
	}
	if len(req.Password) < minPasswordLength {
		return c.JSON(400, "password must be at least 8 characters")
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		log.Println("Error hashing password:", err)
		return c.JSON(500, "internal server error")
	}

	id, err := uuid.NewRandom()
	if err != nil {
		return c.JSON(500, "failed to generate UUID")
	}

	base := deriveUsername(email)
	username := base
	for attempt := 0; ; attempt++ {
		_, err = a.DB.Exec(
			"INSERT INTO users (id, username, email, name, password_hash, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
			id, username, email, req.Name, string(hash), time.Now().UTC(),
		)
		if err == nil {
			break
		}
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			if strings.Contains(pgErr.ConstraintName, "email") {
				return c.JSON(409, "email already registered")
			}
			if attempt >= 5 {
				log.Println("Error creating user: too many username collisions")
				return c.JSON(500, "internal server error")
			}
			suffix, sErr := randomSuffix()
			if sErr != nil {
				return c.JSON(500, "internal server error")
			}
			username = base + "-" + suffix
			continue
		}
		log.Println("Error creating user:", err)
		return c.JSON(500, "internal server error")
	}

	token, err := a.createSession(id)
	if err != nil {
		log.Println("Error creating session:", err)
		return c.JSON(500, "internal server error")
	}
	c.SetCookie(sessionCookie(token, int(sessionDuration.Seconds())))

	return c.JSON(200, User{
		ID: id, Name: req.Name, Username: username, Email: email, Currency: "USD",
		ShareCategorizationCorrections: true, IsAdmin: isAdminEmail(email),
	})
}

type loginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (a *App) login(c *echo.Context) error {
	var req loginRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}

	email := strings.ToLower(strings.TrimSpace(req.Email))
	var user User
	var country sql.NullString
	var hash sql.NullString
	err := a.DB.QueryRow(
		"SELECT id, name, username, email, currency, country, share_categorization_corrections, password_hash FROM users WHERE email=$1",
		email,
	).Scan(&user.ID, &user.Name, &user.Username, &user.Email, &user.Currency, &country, &user.ShareCategorizationCorrections, &hash)
	if err == sql.ErrNoRows || !hash.Valid {
		return c.JSON(401, "invalid email or password")
	}
	if err != nil {
		log.Println("Error looking up user:", err)
		return c.JSON(500, "internal server error")
	}
	if bcrypt.CompareHashAndPassword([]byte(hash.String), []byte(req.Password)) != nil {
		return c.JSON(401, "invalid email or password")
	}
	user.Country = nullStringPtr(country)
	user.IsAdmin = isAdminEmail(user.Email)

	token, err := a.createSession(user.ID)
	if err != nil {
		log.Println("Error creating session:", err)
		return c.JSON(500, "internal server error")
	}
	c.SetCookie(sessionCookie(token, int(sessionDuration.Seconds())))

	return c.JSON(200, user)
}

func (a *App) logout(c *echo.Context) error {
	if cookie, err := c.Cookie(sessionCookieName); err == nil && cookie.Value != "" {
		_, _ = a.DB.Exec("DELETE FROM sessions WHERE token_hash=$1", hashToken(cookie.Value))
	}
	c.SetCookie(sessionCookie("", -1))
	return c.JSON(200, map[string]string{"status": "signed out"})
}

func (a *App) me(c *echo.Context) error {
	userID := userIDFromContext(c)
	var user User
	var country sql.NullString
	err := a.DB.QueryRow(
		"SELECT id, name, username, email, currency, country, share_categorization_corrections FROM users WHERE id=$1",
		userID,
	).Scan(&user.ID, &user.Name, &user.Username, &user.Email, &user.Currency, &country, &user.ShareCategorizationCorrections)
	if err != nil {
		log.Println("Error loading current user:", err)
		return c.JSON(500, "internal server error")
	}
	user.Country = nullStringPtr(country)
	user.IsAdmin = isAdminEmail(user.Email)
	return c.JSON(200, user)
}
