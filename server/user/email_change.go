package user

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/emailaddr"
	"github.com/devnyxie/relorum/mail"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/labstack/echo/v5"
)

var errEmailUnchanged = errors.New("that's already your email")

type changeEmailRequest struct {
	Email string `json:"email"`
	// Required only when the account has a password; otherwise a recent
	// sign-in stands in for it.
	Password string `json:"password"`
}

type changeEmailResponse struct {
	// Set when a code went to the new address and the change waits on it.
	Pending string `json:"pending,omitempty"`
	User    *User  `json:"user,omitempty"`
}

// ChangeEmail - POST /users/me/email - wrapped in requireAuth. With email
// set up, sends a code to the new address and changes nothing yet; without
// it, there's nothing to prove the address with, so it changes right away.
func (s *Service) ChangeEmail(c *echo.Context) error {
	var req changeEmailRequest
	if err := decodeStrict(c, &req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	email, err := emailaddr.Parse(req.Email)
	if err != nil {
		return c.JSON(400, "enter a valid email address")
	}
	userID := auth.UserIDFromContext(c)
	err = s.checkPassword(userID, req.Password, true)
	if errors.Is(err, errNoPasswordNeeded) {
		err = s.requireRecentSignIn(c)
	}
	if err != nil {
		return reauthError(c, err)
	}
	if err := s.emailAvailable(userID, email); err != nil {
		return changeEmailError(c, err)
	}

	if s.Mail == nil {
		u, err := s.setEmail(c.Request().Context(), userID, email, false)
		if err != nil {
			return changeEmailError(c, err)
		}
		return c.JSON(200, changeEmailResponse{User: &u})
	}
	if err := s.issueCode(c.Request().Context(), userID, email, purposeChangeEmail); err != nil {
		if errors.Is(err, errCodeTooSoon) {
			return c.JSON(429, err.Error())
		}
		if errors.Is(err, errSendFailed) {
			return c.JSON(502, sendFailedMessage)
		}
		log.Println("Error sending email change code:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(202, changeEmailResponse{Pending: email})
}

type confirmEmailRequest struct {
	Code string `json:"code"`
}

// ConfirmEmailChange - POST /users/me/email/confirm - wrapped in
// requireAuth. The code was sent to the new address, so entering it proves
// that address; the old one is told about the change.
func (s *Service) ConfirmEmailChange(c *echo.Context) error {
	var req confirmEmailRequest
	if err := decodeStrict(c, &req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	userID := auth.UserIDFromContext(c)
	ctx := c.Request().Context()
	email, err := s.consumeCodeFor(ctx, userID, purposeChangeEmail, req.Code)
	if err != nil {
		return codeError(c, err)
	}
	u, err := s.setEmail(ctx, userID, email, true)
	if err != nil {
		return changeEmailError(c, err)
	}
	return c.JSON(200, u)
}

func (s *Service) emailAvailable(userID uuid.UUID, email string) error {
	var owner uuid.UUID
	err := s.DB.QueryRow(`SELECT id FROM users WHERE email=$1`, email).Scan(&owner)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		return nil
	case err != nil:
		return err
	case owner == userID:
		return errEmailUnchanged
	default:
		return ErrEmailTaken
	}
}

// setEmail moves the account to email and, with mail set up, tells the
// address it left. verified records that a code just proved the address.
func (s *Service) setEmail(ctx context.Context, userID uuid.UUID, email string, verified bool) (User, error) {
	var old string
	if err := s.DB.QueryRowContext(ctx, `SELECT email FROM users WHERE id=$1`, userID).Scan(&old); err != nil {
		return User{}, err
	}
	var u User
	err := s.DB.QueryRowContext(ctx,
		`UPDATE users SET email=$1, email_verified_at = CASE WHEN $2 THEN now() ELSE email_verified_at END
		 WHERE id=$3 RETURNING `+userColumns,
		email, verified, userID,
	).Scan(u.scanTargets()...)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return User{}, ErrEmailTaken
	}
	if err != nil {
		return User{}, err
	}
	if s.Mail != nil && old != email {
		if err := s.Mail.Send(ctx, emailChangedMessage(old, email)); err != nil {
			log.Println("Error notifying the previous email address:", err)
		}
	}
	return u, nil
}

func changeEmailError(c *echo.Context, err error) error {
	switch {
	case errors.Is(err, errEmailUnchanged):
		return c.JSON(400, err.Error())
	case errors.Is(err, ErrEmailTaken):
		return c.JSON(409, "another account already uses that email")
	}
	log.Println("Error changing email:", err)
	return c.JSON(500, "internal server error")
}

func emailChangedMessage(to, newEmail string) mail.Message {
	text := fmt.Sprintf("Your Relorum account now uses %s. You'll sign in with that address from now on.\n\nIf you didn't make this change, contact whoever runs your Relorum right away.\n", newEmail)
	return mail.Message{
		To:      to,
		Subject: "Your Relorum email was changed",
		Text:    text,
		HTML: fmt.Sprintf(
			`<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:420px;margin:0 auto;padding:32px 24px;color:#111">`+
				`<p style="margin:0 0 16px;font-size:15px;line-height:1.5">Your Relorum account now uses <strong>%s</strong>. You'll sign in with that address from now on.</p>`+
				`<p style="margin:0;font-size:13px;line-height:1.5;color:#666">If you didn't make this change, contact whoever runs your Relorum right away.</p></div>`,
			newEmail,
		),
	}
}
