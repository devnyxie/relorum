package user

import (
	"context"
	"database/sql"
	"errors"
	"log"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/emailaddr"
	"github.com/devnyxie/relorum/mail"
	"github.com/labstack/echo/v5"
)

// SendTestEmail sends a test email to this address, returning the SMTP
// server's own error so whoever runs the instance can fix the settings.
func (s *Service) SendTestEmail(ctx context.Context, to string) error {
	if s.Mail == nil {
		return errMailDisabled
	}
	text := "Email works on your Relorum. Sign-up codes and password resets will arrive like this one.\n"
	return s.Mail.Send(ctx, mail.Message{
		To:      to,
		Subject: "Relorum test email",
		Text:    text,
		HTML: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:420px;margin:0 auto;padding:32px 24px;color:#111">` +
			`<p style="margin:0;font-size:15px;line-height:1.5">Email works on your Relorum. Sign-up codes and password resets will arrive like this one.</p></div>`,
	})
}

// HandleSendTestEmail - POST /instance/mail/test, owner only. Sends to the
// owner's own address.
func (s *Service) HandleSendTestEmail(c *echo.Context) error {
	u, err := s.userByID(auth.UserIDFromContext(c))
	if err != nil {
		log.Println("Error loading user:", err)
		return c.JSON(500, "internal server error")
	}
	err = s.SendTestEmail(c.Request().Context(), u.Email)
	if errors.Is(err, errMailDisabled) {
		return c.JSON(503, err.Error())
	}
	if err != nil {
		// The owner asked for the details: this is the only place they show.
		return c.JSON(502, err.Error())
	}
	return c.JSON(200, map[string]string{"sent_to": u.Email})
}

// VerifyEmailOffline marks an address as proven - `relorum verify-email`,
// for when codes can't arrive.
func (s *Service) VerifyEmailOffline(email string) error {
	res, err := s.DB.Exec(
		`UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE email = $1`,
		emailaddr.Normalize(email),
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return sql.ErrNoRows
	}
	return nil
}
