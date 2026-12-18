package user

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/emailaddr"
	"github.com/devnyxie/relorum/instance"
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

// createUser inserts the account and gives it its place in the instance
// (owner or invited member) in one transaction. passwordHash is NULL for an
// OAuth-only account. emailVerified is true when a provider vouched for the
// address or the instance can't send mail to prove it.
func createUser(db *sql.DB, firstName, lastName, email string, passwordHash sql.NullString, emailVerified bool, inviteToken string) (uuid.UUID, error) {
	tx, err := db.Begin()
	if err != nil {
		return uuid.Nil, err
	}
	defer tx.Rollback()

	id := uuid.New()
	now := time.Now().UTC()
	_, err = tx.Exec(
		`INSERT INTO users (id, email, first_name, last_name, password_hash, email_verified_at, created_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		id, email, firstName, lastName, passwordHash, sql.NullTime{Time: now, Valid: emailVerified}, now,
	)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return uuid.Nil, ErrEmailTaken
	}
	if err != nil {
		return uuid.Nil, err
	}
	if _, err := instance.Join(tx, id, inviteToken); err != nil {
		return uuid.Nil, err
	}
	return id, tx.Commit()
}

type signupRequest struct {
	FirstName string `json:"first_name"`
	LastName  string `json:"last_name"`
	Email     string `json:"email"`
	Password  string `json:"password"`
	// Required once the instance has an owner.
	Invite string `json:"invite"`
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

	verified := s.Mail == nil
	id, err := createUser(s.DB, firstName, lastName, email, sql.NullString{String: string(hash), Valid: true}, verified, req.Invite)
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
	if errors.Is(err, instance.ErrInviteRequired) {
		return c.JSON(403, "this instance only accepts new accounts through an invite link")
	}
	if err != nil {
		log.Println("Error creating user:", err)
		return c.JSON(500, "internal server error")
	}
	if err := applyRegion(s.DB, id, Region{Currency: req.Currency, Timezone: req.Timezone, Country: req.Country}); err != nil {
		log.Println("Error applying signup region:", err)
	}

	if verified {
		u, err := s.userByID(id)
		if err != nil {
			log.Println("Error loading new user:", err)
			return c.JSON(500, "internal server error")
		}
		return s.startSession(c, u)
	}
	// No session until the address is proven (POST /auth/verify-email).
	err = s.issueCode(c.Request().Context(), id, email, purposeVerifyEmail)
	return c.JSON(202, verificationRequired(email, err))
}

// sendFailedMessage is shown wherever a code couldn't be sent.
const sendFailedMessage = "couldn't send the email: try again in a minute, and if it keeps failing ask the instance's owner to check its email settings"

type verificationResponse struct {
	Status string `json:"status"`
	Email  string `json:"email"`
	// Sent is false when the code couldn't be sent; the form offers a
	// resend straight away.
	Sent bool `json:"sent"`
}

// verificationRequired is the response for a password account that still
// has to enter its code, given how issuing that code went.
func verificationRequired(email string, issueErr error) verificationResponse {
	if issueErr != nil && !errors.Is(issueErr, errCodeTooSoon) && !errors.Is(issueErr, errSendFailed) {
		log.Println("Error issuing verification code:", issueErr)
	}
	return verificationResponse{
		Status: "verification_required",
		Email:  email,
		Sent:   issueErr == nil || errors.Is(issueErr, errCodeTooSoon),
	}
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
	if !verified && s.Mail == nil {
		// Mail was switched off after this account signed up: the code can
		// never arrive, and the password is proof enough.
		if _, err := s.DB.Exec(`UPDATE users SET email_verified_at=now() WHERE id=$1`, u.ID); err != nil {
			log.Println("Error verifying account:", err)
			return c.JSON(500, "internal server error")
		}
		verified = true
	}
	if !verified {
		err := s.issueCode(c.Request().Context(), u.ID, u.Email, purposeVerifyEmail)
		return c.JSON(202, verificationRequired(u.Email, err))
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
	return c.JSON(200, u)
}

func (s *Service) Logout(c *echo.Context) error {
	if token := s.Auth.SessionToken(c); token != "" {
		_ = s.Auth.DeleteSession(token)
	}
	c.SetCookie(auth.SessionCookie("", -1))
	return c.JSON(200, map[string]string{"status": "signed out"})
}

func (s *Service) userByID(id uuid.UUID) (User, error) {
	var u User
	err := s.DB.QueryRow("SELECT "+userColumns+" FROM users WHERE id=$1", id).Scan(u.scanTargets()...)
	return u, err
}

func (s *Service) Me(c *echo.Context) error {
	u, err := s.userByID(auth.UserIDFromContext(c))
	if err != nil {
		log.Println("Error loading current user:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, u)
}
