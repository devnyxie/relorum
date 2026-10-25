package user

import (
	"crypto/rand"
	"crypto/subtle"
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
	"github.com/devnyxie/relorum/emailaddr"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/labstack/echo/v5"
	"golang.org/x/crypto/bcrypt"
)

// ErrEmailTaken is createUser's distinguished error for the one collision
// callers need to react to differently (password signup 409s; Google
// signup instead falls back to linking the existing account - see
// server/user/oauth.go).
var ErrEmailTaken = errors.New("email already registered")

// createUser is the row-insert shared by password signup and OAuth
// signup: generate an id, derive a username from the email with
// collision-retry, insert. passwordHash is NULL for an OAuth-only
// account - Login already treats a NULL hash as "can't password login"
// via the sql.NullString check below. emailVerified is true when a
// provider vouched for the address; a password signup proves it by code.
func createUser(db *sql.DB, firstName, lastName, email string, passwordHash sql.NullString, emailVerified bool) (uuid.UUID, string, error) {
	id, err := uuid.NewRandom()
	if err != nil {
		return uuid.UUID{}, "", err
	}

	now := time.Now().UTC()
	verifiedAt := sql.NullTime{Time: now, Valid: emailVerified}
	base := deriveUsername(email)
	username := base
	for attempt := 0; ; attempt++ {
		_, err = db.Exec(
			`INSERT INTO users (id, username, email, first_name, last_name, password_hash, email_verified_at, created_at)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
			id, username, email, firstName, lastName, passwordHash, verifiedAt, now,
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
	Country  string `json:"country"`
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

	if !inviteCodeMatches(req.InviteCode) {
		return c.JSON(403, "invalid invite code")
	}

	firstName, lastName, err := parseNames(req.FirstName, req.LastName)
	if err != nil {
		return c.JSON(400, err.Error())
	}
	email, err := emailaddr.Parse(req.Email)
	if err != nil {
		return c.JSON(400, err.Error())
	}
	if err := validateNewPassword(req.Password, email); err != nil {
		return c.JSON(400, err.Error())
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		log.Println("Error hashing password:", err)
		return c.JSON(500, "internal server error")
	}

	id, _, err := createUser(s.DB, firstName, lastName, email, sql.NullString{String: string(hash), Valid: true}, false)
	if errors.Is(err, ErrEmailTaken) {
		// Nobody has proven an unverified signup's address, so signing up
		// again just replaces its details; the code still goes to the inbox.
		err = s.DB.QueryRow(
			`UPDATE users SET first_name=$1, last_name=$2, password_hash=$3
			 WHERE email=$4 AND email_verified_at IS NULL RETURNING id`,
			firstName, lastName, string(hash), email,
		).Scan(&id)
		if errors.Is(err, sql.ErrNoRows) {
			return c.JSON(409, "email already registered")
		}
	}
	if err != nil {
		log.Println("Error creating user:", err)
		return c.JSON(500, "internal server error")
	}
	if err := applyRegion(s.DB, id, Region{Currency: req.Currency, Timezone: req.Timezone, Country: req.Country}); err != nil {
		log.Println("Error applying signup region:", err)
	}

	// No session until the address is proven (POST /auth/verify-email).
	if err := s.issueCode(c.Request().Context(), id, email, purposeVerifyEmail); err != nil {
		log.Println("Error sending verification code:", err)
	}
	return c.JSON(202, verificationRequired(email))
}

// inviteCodeMatches gates every new account; no INVITE_CODE means nobody gets in.
func inviteCodeMatches(code string) bool {
	want := os.Getenv("INVITE_CODE")
	return want != "" && subtle.ConstantTimeCompare([]byte(strings.TrimSpace(code)), []byte(want)) == 1
}

// The response for a password account that still has to enter its code.
func verificationRequired(email string) map[string]string {
	return map[string]string{"status": "verification_required", "email": email}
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

	email := emailaddr.Normalize(req.Email)
	var u User
	var hash sql.NullString
	var verified bool
	err := s.DB.QueryRow(
		"SELECT "+userColumns+", password_hash, email_verified_at IS NOT NULL FROM users WHERE email=$1",
		email,
	).Scan(append(u.scanTargets(), &hash, &verified)...)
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
	if !verified {
		if err := s.issueCode(c.Request().Context(), u.ID, u.Email, purposeVerifyEmail); err != nil && !errors.Is(err, errCodeTooSoon) {
			log.Println("Error sending verification code:", err)
		}
		return c.JSON(202, verificationRequired(u.Email))
	}
	return s.startSession(c, u)
}

// startSession signs the user in on this response and returns them.
func (s *Service) startSession(c *echo.Context, u User) error {
	token, err := s.Auth.CreateSession(u.ID)
	if err != nil {
		log.Println("Error creating session:", err)
		return c.JSON(500, "internal server error")
	}
	c.SetCookie(auth.SessionCookie(token, int(auth.SessionDuration.Seconds())))
	u.IsAdmin = auth.IsAdminEmail(u.Email)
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
