package user

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"log"
	"math/big"
	"time"

	"github.com/devnyxie/relorum/mail"
	"github.com/google/uuid"
)

// What an emailed code can prove.
type codePurpose string

const (
	purposeVerifyEmail   codePurpose = "verify_email"
	purposeResetPassword codePurpose = "reset_password"
	// The code goes to the new address and the row remembers it.
	purposeChangeEmail codePurpose = "change_email"
)

var (
	// errMailDisabled: the instance has no SMTP server, so no code can be sent.
	errMailDisabled = errors.New("email is not set up on this instance")
	// errSendFailed: the SMTP server refused or couldn't be reached.
	errSendFailed = errors.New("couldn't send the email")
)

const (
	codeTTL         = 10 * time.Minute
	maxCodeAttempts = 5
	resendCooldown  = time.Minute
	maxCodesPerHour = 5
)

var (
	errCodeInvalid = errors.New("that code is wrong or has expired")
	errCodeTooSoon = errors.New("wait a minute before asking for another code")
)

// hashCode binds a code to its user and purpose, so a hash copied between
// rows proves nothing.
func hashCode(userID uuid.UUID, purpose codePurpose, code string) string {
	h := sha256.Sum256([]byte(userID.String() + ":" + string(purpose) + ":" + code))
	return hex.EncodeToString(h[:])
}

func newCode() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%06d", n.Int64()), nil
}

// issueCode emails a fresh code to email, replacing any earlier one for the
// same purpose. Rate-limited per user so it can't be used to spam an inbox.
func (s *Service) issueCode(ctx context.Context, userID uuid.UUID, email string, purpose codePurpose) error {
	var target sql.NullString
	if purpose == purposeChangeEmail {
		target = sql.NullString{String: email, Valid: true}
	}
	if s.Mail == nil {
		return errMailDisabled
	}
	code, err := newCode()
	if err != nil {
		return err
	}
	// The transaction outlives the request: once the email is sent, its
	// code must be committed even if the client has gone.
	db := context.WithoutCancel(ctx)
	tx, err := s.DB.BeginTx(db, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	// One send per user and purpose at a time, so parallel requests can't all
	// pass the limit below during a slow send; the loser is told to wait.
	var locked bool
	if err := tx.QueryRowContext(db,
		`SELECT pg_try_advisory_xact_lock(hashtext('relorum.email_code:' || $1::text || ':' || $2::text))`,
		userID, purpose,
	).Scan(&locked); err != nil {
		return err
	}
	if !locked {
		return errCodeTooSoon
	}
	var recent int
	var last sql.NullTime
	if err := tx.QueryRowContext(db,
		`SELECT count(*), max(created_at) FROM email_codes
		 WHERE user_id=$1 AND purpose=$2 AND created_at > now() - interval '1 hour'`,
		userID, purpose,
	).Scan(&recent, &last); err != nil {
		return err
	}
	if recent >= maxCodesPerHour || (last.Valid && time.Since(last.Time) < resendCooldown) {
		return errCodeTooSoon
	}
	if _, err := tx.ExecContext(db,
		`UPDATE email_codes SET consumed_at=now() WHERE user_id=$1 AND purpose=$2 AND consumed_at IS NULL`,
		userID, purpose,
	); err != nil {
		return err
	}
	if _, err := tx.ExecContext(db,
		`INSERT INTO email_codes (id, user_id, purpose, code_hash, expires_at, email) VALUES ($1, $2, $3, $4, $5, $6)`,
		uuid.New(), userID, purpose, hashCode(userID, purpose, code), time.Now().Add(codeTTL), target,
	); err != nil {
		return err
	}
	// Sent before commit: a failed send keeps the previous code alive and
	// doesn't count against the hourly limit.
	if err := s.Mail.Send(ctx, codeMessage(email, purpose, code)); err != nil {
		log.Printf("Error sending %s code: %v", purpose, err)
		return errSendFailed
	}
	return tx.Commit()
}

// consumeCode accepts the latest live code for this purpose once. Every
// wrong guess counts; after maxCodeAttempts the code is dead.
func (s *Service) consumeCode(ctx context.Context, userID uuid.UUID, purpose codePurpose, code string) error {
	_, err := s.consumeCodeFor(ctx, userID, purpose, code)
	return err
}

// consumeCodeFor is consumeCode that also returns the address the code was
// sent to, for purposes that record one.
func (s *Service) consumeCodeFor(ctx context.Context, userID uuid.UUID, purpose codePurpose, code string) (string, error) {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return "", err
	}
	defer tx.Rollback()

	var id uuid.UUID
	var stored string
	var attempts int
	var target sql.NullString
	err = tx.QueryRowContext(ctx,
		`SELECT id, code_hash, attempts, email FROM email_codes
		 WHERE user_id=$1 AND purpose=$2 AND consumed_at IS NULL AND expires_at > now()
		 ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
		userID, purpose,
	).Scan(&id, &stored, &attempts, &target)
	if errors.Is(err, sql.ErrNoRows) {
		return "", errCodeInvalid
	}
	if err != nil {
		return "", err
	}
	if attempts >= maxCodeAttempts {
		return "", errCodeInvalid
	}
	if subtle.ConstantTimeCompare([]byte(stored), []byte(hashCode(userID, purpose, code))) != 1 {
		if _, err := tx.ExecContext(ctx, `UPDATE email_codes SET attempts=attempts+1 WHERE id=$1`, id); err != nil {
			return "", err
		}
		if err := tx.Commit(); err != nil {
			return "", err
		}
		return "", errCodeInvalid
	}
	if _, err := tx.ExecContext(ctx, `UPDATE email_codes SET consumed_at=now() WHERE id=$1`, id); err != nil {
		return "", err
	}
	return target.String, tx.Commit()
}

func codeMessage(to string, purpose codePurpose, code string) mail.Message {
	subject, lead := "Your Relorum code", "Here's your code to finish signing up for Relorum:"
	switch purpose {
	case purposeResetPassword:
		subject, lead = "Reset your Relorum password", "Here's your code to reset your Relorum password:"
	case purposeChangeEmail:
		subject, lead = "Confirm your new Relorum email", "Here's your code to make this your Relorum email:"
	}
	tail := "It works for 10 minutes. If you didn't ask for it, you can ignore this email."
	return mail.Message{
		To:      to,
		Subject: fmt.Sprintf("%s: %s", subject, code),
		Text:    fmt.Sprintf("%s\n\n%s\n\n%s\n", lead, code, tail),
		HTML: fmt.Sprintf(
			`<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:420px;margin:0 auto;padding:32px 24px;color:#111">`+
				`<p style="margin:0 0 20px;font-size:15px;line-height:1.5">%s</p>`+
				`<p style="margin:0 0 20px;font-size:32px;font-weight:600;letter-spacing:8px;font-variant-numeric:tabular-nums">%s</p>`+
				`<p style="margin:0;font-size:13px;line-height:1.5;color:#666">%s</p></div>`,
			lead, code, tail,
		),
	}
}
