package user

import (
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"errors"
	"log"
	"strings"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/emailaddr"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
	"golang.org/x/crypto/bcrypt"
)

// Email verification and password recovery, both proven by a 6-digit code
// (email_codes.go). Every endpoint answers the same way for an unknown
// email as for a known one, so none of them reveals who has an account.

func (s *Service) userByEmail(email string) (User, bool, error) {
	var u User
	var verified bool
	err := s.DB.QueryRow(
		"SELECT "+userColumns+", email_verified_at IS NOT NULL FROM users WHERE email=$1", email,
	).Scan(append(u.scanTargets(), &verified)...)
	return u, verified, err
}

type verifyEmailRequest struct {
	Email string `json:"email"`
	Code  string `json:"code"`
}

// VerifyEmail - POST /auth/verify-email - the code from signup (or from a
// sign-in to a not-yet-verified account). Signs the user in.
func (s *Service) VerifyEmail(c *echo.Context) error {
	var req verifyEmailRequest
	if err := decodeStrict(c, &req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	email, err := emailaddr.Parse(req.Email)
	if err != nil {
		return c.JSON(400, err.Error())
	}
	u, verified, err := s.userByEmail(email)
	if errors.Is(err, sql.ErrNoRows) || verified {
		return c.JSON(400, errCodeInvalid.Error())
	}
	if err != nil {
		log.Println("Error looking up user:", err)
		return c.JSON(500, "internal server error")
	}
	if err := s.consumeCode(c.Request().Context(), u.ID, purposeVerifyEmail, strings.TrimSpace(req.Code)); err != nil {
		return codeError(c, err)
	}
	if _, err := s.DB.Exec(`UPDATE users SET email_verified_at=now() WHERE id=$1`, u.ID); err != nil {
		log.Println("Error verifying email:", err)
		return c.JSON(500, "internal server error")
	}
	return s.startSession(c, u)
}

type emailRequest struct {
	Email string `json:"email"`
}

// ResendVerification - POST /auth/verify-email/resend.
func (s *Service) ResendVerification(c *echo.Context) error {
	var req emailRequest
	if err := decodeStrict(c, &req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	email, err := emailaddr.Parse(req.Email)
	if err != nil {
		return c.JSON(400, err.Error())
	}
	u, verified, err := s.userByEmail(email)
	if err == nil && !verified {
		err = s.issueCode(c.Request().Context(), u.ID, u.Email, purposeVerifyEmail)
	}
	return sentResponse(c, err)
}

// ForgotPassword - POST /auth/password/forgot. Works for accounts that
// never had a password too: it's how losing a linked login (a deleted
// GitHub account) never locks anyone out.
func (s *Service) ForgotPassword(c *echo.Context) error {
	var req emailRequest
	if err := decodeStrict(c, &req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	email, err := emailaddr.Parse(req.Email)
	if err != nil {
		return c.JSON(400, err.Error())
	}
	if s.Mail == nil {
		// Answered before the lookup: whether the account exists stays private.
		return sentResponse(c, errMailDisabled)
	}
	u, _, err := s.userByEmail(email)
	if err == nil {
		err = s.issueCode(c.Request().Context(), u.ID, u.Email, purposeResetPassword)
	}
	return sentResponse(c, err)
}

type resetPasswordRequest struct {
	Email    string `json:"email"`
	Code     string `json:"code"`
	Password string `json:"password"`
}

// ResetPassword - POST /auth/password/reset. Sets the new password, counts
// as proof of the email, signs out every session and signs this one in.
func (s *Service) ResetPassword(c *echo.Context) error {
	var req resetPasswordRequest
	if err := decodeStrict(c, &req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	email, err := emailaddr.Parse(req.Email)
	if err != nil {
		return c.JSON(400, err.Error())
	}
	if err := validateNewPassword(req.Password, email); err != nil {
		return c.JSON(400, err.Error())
	}
	u, _, err := s.userByEmail(email)
	if errors.Is(err, sql.ErrNoRows) {
		return c.JSON(400, errCodeInvalid.Error())
	}
	if err != nil {
		log.Println("Error looking up user:", err)
		return c.JSON(500, "internal server error")
	}
	if err := s.consumeCode(c.Request().Context(), u.ID, purposeResetPassword, strings.TrimSpace(req.Code)); err != nil {
		return codeError(c, err)
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		log.Println("Error hashing password:", err)
		return c.JSON(500, "internal server error")
	}
	if _, err := s.DB.Exec(
		`UPDATE users SET password_hash=$1, email_verified_at=COALESCE(email_verified_at, now()) WHERE id=$2`,
		string(hash), u.ID,
	); err != nil {
		log.Println("Error resetting password:", err)
		return c.JSON(500, "internal server error")
	}
	if err := s.Auth.DeleteAllSessions(u.ID); err != nil {
		log.Println("Error signing out sessions:", err)
	}
	return s.startSession(c, u)
}

type reauthRequest struct {
	Password string `json:"password"`
}

// Reauthenticate - POST /auth/reauth - wrapped in requireAuth. Confirms the
// password and swaps this session for a fresh one, which unlocks actions
// that need a recent sign-in (linking or unlinking a login).
func (s *Service) Reauthenticate(c *echo.Context) error {
	var req reauthRequest
	if err := decodeStrict(c, &req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	userID := auth.UserIDFromContext(c)
	if err := s.checkPassword(userID, req.Password, true); err != nil {
		if errors.Is(err, errNoPasswordNeeded) {
			return c.JSON(400, "this account has no password")
		}
		return reauthError(c, err)
	}
	if token := s.Auth.SessionToken(c); token != "" {
		_ = s.Auth.DeleteSession(token)
	}
	token, err := s.Auth.CreateSession(userID)
	if err != nil {
		log.Println("Error creating session:", err)
		return c.JSON(500, "internal server error")
	}
	c.SetCookie(auth.SessionCookie(token, int(auth.SessionDuration.Seconds())))
	return c.NoContent(204)
}

// UnlinkLogin - DELETE /users/me/logins/:provider - wrapped in requireAuth.
// Needs a recent sign-in, and never removes the last way in.
func (s *Service) UnlinkLogin(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	if err := s.requireRecentSignIn(c); err != nil {
		return reauthError(c, err)
	}
	var hasPassword bool
	var logins int
	if err := s.DB.QueryRow(
		`SELECT u.password_hash IS NOT NULL, (SELECT count(*) FROM oauth_accounts WHERE user_id=u.id)
		 FROM users u WHERE u.id=$1`, userID,
	).Scan(&hasPassword, &logins); err != nil {
		log.Println("Error loading sign-in methods:", err)
		return c.JSON(500, "internal server error")
	}
	if !hasPassword && logins <= 1 {
		return c.JSON(409, "last_sign_in_method")
	}
	removed, err := s.OAuth.UnlinkAccount(userID, c.Param("provider"))
	if err != nil {
		log.Println("Error unlinking login:", err)
		return c.JSON(500, "internal server error")
	}
	if !removed {
		return c.JSON(404, "that login isn't linked")
	}
	return c.NoContent(204)
}

func (s *Service) requireRecentSignIn(c *echo.Context) error {
	age, err := s.Auth.SessionAge(c)
	if err != nil || age > RecentSignIn {
		return ErrReauthRequired
	}
	return nil
}

func codeError(c *echo.Context, err error) error {
	if errors.Is(err, errCodeInvalid) {
		return c.JSON(400, err.Error())
	}
	log.Println("Error checking code:", err)
	return c.JSON(500, "internal server error")
}

// sentResponse answers "sent" for no such account and for a send that's
// too soon alike - either would otherwise tell who has an account. The
// form's own resend countdown covers the second.
func sentResponse(c *echo.Context, err error) error {
	if err == nil || errors.Is(err, sql.ErrNoRows) || errors.Is(err, errCodeTooSoon) {
		return c.NoContent(204)
	}
	if errors.Is(err, errMailDisabled) {
		return c.JSON(503, "email isn't set up on this instance: ask its owner to reset your password")
	}
	if errors.Is(err, errSendFailed) {
		return c.JSON(502, sendFailedMessage)
	}
	log.Println("Error sending code:", err)
	return c.JSON(500, "internal server error")
}

// ResetPasswordOffline gives the account a new random password and signs it
// out everywhere - `relorum reset-password`, for instances without email.
func (s *Service) ResetPasswordOffline(email string) (string, error) {
	email = emailaddr.Normalize(email)
	b := make([]byte, 12)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	password := base64.RawURLEncoding.EncodeToString(b)
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return "", err
	}
	var id uuid.UUID
	err = s.DB.QueryRow(
		`UPDATE users SET password_hash=$1, email_verified_at=COALESCE(email_verified_at, now()) WHERE email=$2 RETURNING id`,
		string(hash), email,
	).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return "", errors.New("no account with that email")
	}
	if err != nil {
		return "", err
	}
	return password, s.Auth.DeleteAllSessions(id)
}
