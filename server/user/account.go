package user

import (
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"os"
	"strings"
	"time"

	"github.com/devnyxie/jinsei-loop/auth"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/labstack/echo/v5"
	"golang.org/x/crypto/bcrypt"
)

const minPasswordLength = 8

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
		_, err = s.DB.Exec(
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

	token, err := s.Auth.CreateSession(id)
	if err != nil {
		log.Println("Error creating session:", err)
		return c.JSON(500, "internal server error")
	}
	c.SetCookie(auth.SessionCookie(token, int(auth.SessionDuration.Seconds())))

	return c.JSON(200, User{
		ID: id, Name: req.Name, Username: username, Email: email, Currency: "USD",
		ShareCategorizationCorrections: true, IsAdmin: auth.IsAdminEmail(email),
	})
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
		"SELECT id, name, username, email, currency, country, share_categorization_corrections, password_hash FROM users WHERE email=$1",
		email,
	).Scan(&u.ID, &u.Name, &u.Username, &u.Email, &u.Currency, &u.Country, &u.ShareCategorizationCorrections, &hash)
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
	err := s.DB.QueryRow(
		"SELECT id, name, username, email, currency, country, share_categorization_corrections FROM users WHERE id=$1",
		userID,
	).Scan(&u.ID, &u.Name, &u.Username, &u.Email, &u.Currency, &u.Country, &u.ShareCategorizationCorrections)
	if err != nil {
		log.Println("Error loading current user:", err)
		return c.JSON(500, "internal server error")
	}
	u.IsAdmin = auth.IsAdminEmail(u.Email)
	return c.JSON(200, u)
}
