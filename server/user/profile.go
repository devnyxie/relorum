package user

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"strings"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
	"golang.org/x/crypto/bcrypt"
)

// RecentSignIn is how fresh a session must be to stand in for a password
// on an account that has none (OAuth-only).
const RecentSignIn = 10 * time.Minute

type LinkedLogin struct {
	Provider string    `json:"provider"`
	LinkedAt time.Time `json:"linked_at"`
}

type accountSecurity struct {
	HasPassword bool          `json:"has_password"`
	Logins      []LinkedLogin `json:"logins"`
}

// GetAccountSecurity - GET /users/me/security - wrapped in requireAuth. How
// the account signs in, for the Account page.
func (s *Service) GetAccountSecurity(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	out := accountSecurity{Logins: []LinkedLogin{}}
	if err := s.DB.QueryRow(`SELECT password_hash IS NOT NULL FROM users WHERE id=$1`, userID).Scan(&out.HasPassword); err != nil {
		log.Println("Error loading account security:", err)
		return c.JSON(500, "internal server error")
	}
	rows, err := s.DB.Query(`SELECT provider, created_at FROM oauth_accounts WHERE user_id=$1 ORDER BY created_at`, userID)
	if err != nil {
		log.Println("Error loading linked logins:", err)
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()
	for rows.Next() {
		var l LinkedLogin
		if err := rows.Scan(&l.Provider, &l.LinkedAt); err != nil {
			log.Println("Error scanning linked login:", err)
			return c.JSON(500, "internal server error")
		}
		out.Logins = append(out.Logins, l)
	}
	return c.JSON(200, out)
}

type updateProfileRequest struct {
	FirstName string `json:"first_name"`
	LastName  string `json:"last_name"`
}

// UpdateProfile - PATCH /users/me/profile - wrapped in requireAuth.
func (s *Service) UpdateProfile(c *echo.Context) error {
	var req updateProfileRequest
	if err := decodeStrict(c, &req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	first, last, err := parseNames(req.FirstName, req.LastName)
	if err != nil {
		return c.JSON(400, err.Error())
	}
	userID := auth.UserIDFromContext(c)
	var u User
	err = s.DB.QueryRow(
		`UPDATE users SET first_name=$1, last_name=$2 WHERE id=$3 RETURNING `+userColumns,
		first, last, userID,
	).Scan(u.scanTargets()...)
	if err != nil {
		log.Println("Error updating profile:", err)
		return c.JSON(500, "internal server error")
	}
	u.IsAdmin = auth.IsAdminEmail(u.Email)
	return c.JSON(200, u)
}

type changePasswordRequest struct {
	// Required only when the account already has a password.
	CurrentPassword string `json:"current_password"`
	NewPassword     string `json:"new_password"`
}

// ChangePassword - PUT /users/me/password - wrapped in requireAuth. Sets a
// first password on an OAuth-only account, or replaces one given the
// current. Signs out every other session either way.
func (s *Service) ChangePassword(c *echo.Context) error {
	var req changePasswordRequest
	if err := decodeStrict(c, &req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	userID := auth.UserIDFromContext(c)
	var email string
	if err := s.DB.QueryRow(`SELECT email FROM users WHERE id=$1`, userID).Scan(&email); err != nil {
		log.Println("Error loading user:", err)
		return c.JSON(500, "internal server error")
	}
	if err := validateNewPassword(req.NewPassword, email); err != nil {
		return c.JSON(400, err.Error())
	}
	// A first password is a new way in, so it needs the same recent sign-in
	// as linking a login; replacing one needs the current password.
	err := s.checkPassword(userID, req.CurrentPassword, true)
	if errors.Is(err, errNoPasswordNeeded) {
		err = s.requireRecentSignIn(c)
	}
	if err != nil {
		return reauthError(c, err)
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(req.NewPassword), bcrypt.DefaultCost)
	if err != nil {
		log.Println("Error hashing password:", err)
		return c.JSON(500, "internal server error")
	}
	if _, err := s.DB.Exec(`UPDATE users SET password_hash=$1 WHERE id=$2`, string(hash), userID); err != nil {
		log.Println("Error updating password:", err)
		return c.JSON(500, "internal server error")
	}
	if err := s.Auth.DeleteOtherSessions(c, userID); err != nil {
		log.Println("Error signing out other sessions:", err)
	}
	return c.NoContent(204)
}

var (
	ErrWrongPassword    = errors.New("password is incorrect")
	ErrReauthRequired   = errors.New("sign in again to confirm it's you")
	ErrEmailMismatch    = errors.New("the email doesn't match this account")
	errNoPasswordNeeded = errors.New("no password set")
)

// checkPassword verifies password against the account's hash. With
// required=false, an account with no password passes (nothing to check).
func (s *Service) checkPassword(userID uuid.UUID, password string, required bool) error {
	var hash sql.NullString
	if err := s.DB.QueryRow(`SELECT password_hash FROM users WHERE id=$1`, userID).Scan(&hash); err != nil {
		return err
	}
	if !hash.Valid {
		if required {
			return errNoPasswordNeeded
		}
		return nil
	}
	if bcrypt.CompareHashAndPassword([]byte(hash.String), []byte(password)) != nil {
		return ErrWrongPassword
	}
	return nil
}

// ConfirmDeletion is the gate in front of deleting an account: the typed
// email must match, plus the password - or, with none set, a recent sign-in.
func (s *Service) ConfirmDeletion(c *echo.Context, email, password string) error {
	userID := auth.UserIDFromContext(c)
	var actual string
	if err := s.DB.QueryRow(`SELECT email FROM users WHERE id=$1`, userID).Scan(&actual); err != nil {
		return err
	}
	if !strings.EqualFold(strings.TrimSpace(email), actual) {
		return ErrEmailMismatch
	}
	err := s.checkPassword(userID, password, true)
	if !errors.Is(err, errNoPasswordNeeded) {
		return err
	}
	return s.requireRecentSignIn(c)
}

// ReauthStatus maps ConfirmDeletion/checkPassword errors to a response,
// or returns false when the error is unexpected.
func ReauthStatus(err error) (int, string, bool) {
	switch {
	case errors.Is(err, ErrWrongPassword):
		return 403, err.Error(), true
	case errors.Is(err, ErrEmailMismatch):
		return 400, err.Error(), true
	case errors.Is(err, ErrReauthRequired):
		return 403, "reauth_required", true
	}
	return 0, "", false
}

func reauthError(c *echo.Context, err error) error {
	if status, msg, ok := ReauthStatus(err); ok {
		return c.JSON(status, msg)
	}
	log.Println("Error verifying password:", err)
	return c.JSON(500, "internal server error")
}

func decodeStrict(c *echo.Context, dst any) error {
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	return decoder.Decode(dst)
}
