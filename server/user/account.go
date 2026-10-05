package user

import (
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/labstack/echo/v5"
	"golang.org/x/crypto/bcrypt"
)

const minPasswordLength = 8

// ErrEmailTaken is createUser's distinguished error for the one collision
// callers need to react to differently (password signup 409s; Google
// signup instead falls back to linking the existing account - see
// server/user/oauth.go).
var ErrEmailTaken = errors.New("email already registered")

// createUser is the row-insert shared by password signup and Google
// signup: generate an id, derive a username from the email with
// collision-retry, insert. passwordHash is NULL for an OAuth-only
// account - Login already treats a NULL hash as "can't password login"
// via the sql.NullString check below.
func createUser(db *sql.DB, firstName, lastName, email string, passwordHash sql.NullString) (uuid.UUID, string, error) {
	id, err := uuid.NewRandom()
	if err != nil {
		return uuid.UUID{}, "", err
	}

	base := deriveUsername(email)
	username := base
	for attempt := 0; ; attempt++ {
		_, err = db.Exec(
			"INSERT INTO users (id, username, email, first_name, last_name, password_hash, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)",
			id, username, email, firstName, lastName, passwordHash, time.Now().UTC(),
		)
		if err == nil {
			return id, username, nil
		}
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			if strings.Contains(pgErr.ConstraintName, "email") {
				return uuid.UUID{}, "", ErrEmailTaken
			}
			if attempt >= 5 {
				return uuid.UUID{}, "", fmt.Errorf("too many username collisions")
			}
			suffix, sErr := randomSuffix()
			if sErr != nil {
				return uuid.UUID{}, "", sErr
			}
			username = base + "-" + suffix
			continue
		}
		return uuid.UUID{}, "", err
	}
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
	FirstName  string `json:"first_name"`
	LastName   string `json:"last_name"`
	Email      string `json:"email"`
	Password   string `json:"password"`
	InviteCode string `json:"invite_code"`
	// Optional, from the browser: the account starts in the visitor's own
	// currency and time zone instead of a server-side guess.
	Currency string `json:"currency"`
	Timezone string `json:"timezone"`
}

func (s *Service) Signup(c *echo.Context) error {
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

	req.FirstName = strings.TrimSpace(req.FirstName)
	req.LastName = strings.TrimSpace(req.LastName)
	email := strings.ToLower(strings.TrimSpace(req.Email))
	if req.FirstName == "" || email == "" || !strings.Contains(email, "@") {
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

	id, _, err := createUser(s.DB, req.FirstName, req.LastName, email, sql.NullString{String: string(hash), Valid: true})
	if errors.Is(err, ErrEmailTaken) {
		return c.JSON(409, "email already registered")
	}
	if err != nil {
		log.Println("Error creating user:", err)
		return c.JSON(500, "internal server error")
	}

	token, err := s.Auth.CreateSession(id)
	if err != nil {
		log.Println("Error creating session:", err)
		return c.JSON(500, "internal server error")
	}
	c.SetCookie(auth.SessionCookie(token, int(auth.SessionDuration.Seconds())))

	if err := s.applyRegionalDefaults(id, req.Currency, req.Timezone); err != nil {
		log.Println("Error applying signup currency/time zone:", err)
	}

	var u User
	if err := s.DB.QueryRow("SELECT "+userColumns+" FROM users WHERE id=$1", id).Scan(u.scanTargets()...); err != nil {
		log.Println("Error loading new user:", err)
		return c.JSON(500, "internal server error")
	}
	u.IsAdmin = auth.IsAdminEmail(email)
	return c.JSON(200, u)
}

type loginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (s *Service) Login(c *echo.Context) error {
	var req loginRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}

	email := strings.ToLower(strings.TrimSpace(req.Email))
	var u User
	var hash sql.NullString
	err := s.DB.QueryRow(
		"SELECT "+userColumns+", password_hash FROM users WHERE email=$1",
		email,
	).Scan(append(u.scanTargets(), &hash)...)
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
	u.IsAdmin = auth.IsAdminEmail(u.Email)

	token, err := s.Auth.CreateSession(u.ID)
	if err != nil {
		log.Println("Error creating session:", err)
		return c.JSON(500, "internal server error")
	}
	c.SetCookie(auth.SessionCookie(token, int(auth.SessionDuration.Seconds())))

	return c.JSON(200, u)
}

func (s *Service) Logout(c *echo.Context) error {
	if cookie, err := c.Cookie(auth.CookieName()); err == nil && cookie.Value != "" {
		_ = s.Auth.DeleteSession(cookie.Value)
	}
	c.SetCookie(auth.SessionCookie("", -1))
	return c.JSON(200, map[string]string{"status": "signed out"})
}

func (s *Service) Me(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	var u User
	err := s.DB.QueryRow("SELECT "+userColumns+" FROM users WHERE id=$1", userID).Scan(u.scanTargets()...)
	if err != nil {
		log.Println("Error loading current user:", err)
		return c.JSON(500, "internal server error")
	}
	u.IsAdmin = auth.IsAdminEmail(u.Email)
	return c.JSON(200, u)
}
