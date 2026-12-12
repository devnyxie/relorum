// Package instance is how a self-hosted Relorum is run: who owns it, who may
// join, and what it has been configured to do.
package instance

import (
	"database/sql"
	"errors"
	"log"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type Role string

const (
	Owner  Role = "owner"
	Member Role = "member"
)

// Features says which optional integrations this instance has configured,
// so the app can offer or hide them.
type Features struct {
	Bank   bool `json:"bank"`
	Mail   bool `json:"mail"`
	Google bool `json:"google"`
	GitHub bool `json:"github"`
}

type Service struct {
	DB       *sql.DB
	Features Features
	Version  string
}

type Querier interface {
	Exec(query string, args ...any) (sql.Result, error)
	QueryRow(query string, args ...any) *sql.Row
}

var ErrInviteRequired = errors.New("an invite is required to join this instance")

// Join gives a just-created account its place: the first account runs the
// instance, everyone after needs an unused invite. Call it in the same
// transaction as the account's insert.
func Join(tx *sql.Tx, userID uuid.UUID, inviteToken string) (Role, error) {
	// One join at a time, so two first visitors can't both become owner.
	if _, err := tx.Exec(`SELECT pg_advisory_xact_lock(hashtext('relorum.instance.join'))`); err != nil {
		return "", err
	}
	hasOwner, err := ownerExists(tx)
	if err != nil {
		return "", err
	}
	if !hasOwner {
		_, err := tx.Exec(`UPDATE users SET role = 'owner' WHERE id = $1`, userID)
		return Owner, err
	}
	if inviteToken == "" {
		return "", ErrInviteRequired
	}
	res, err := tx.Exec(
		`UPDATE invites SET accepted_by = $2, accepted_at = now()
		 WHERE token_hash = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()`,
		hashToken(inviteToken), userID,
	)
	if err != nil {
		return "", err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return "", ErrInviteRequired
	}
	return Member, nil
}

func ownerExists(q Querier) (bool, error) {
	var exists bool
	err := q.QueryRow(`SELECT EXISTS (SELECT 1 FROM users WHERE role = 'owner')`).Scan(&exists)
	return exists, err
}

// SetOwner hands the instance to the account with this email.
func SetOwner(db *sql.DB, email string) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var id uuid.UUID
	if err := tx.QueryRow(`SELECT id FROM users WHERE email = $1`, email).Scan(&id); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return errors.New("no account with that email")
		}
		return err
	}
	if _, err := tx.Exec(`UPDATE users SET role = 'member' WHERE role = 'owner' AND id <> $1`, id); err != nil {
		return err
	}
	if _, err := tx.Exec(`UPDATE users SET role = 'owner' WHERE id = $1`, id); err != nil {
		return err
	}
	return tx.Commit()
}

// RequireOwner composes inside auth.RequireAuth.
func (s *Service) RequireOwner(next echo.HandlerFunc) echo.HandlerFunc {
	return func(c *echo.Context) error {
		var role Role
		err := s.DB.QueryRow(`SELECT role FROM users WHERE id = $1`, auth.UserIDFromContext(c)).Scan(&role)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			log.Println("Error checking instance role:", err)
		}
		if role != Owner {
			return c.JSON(403, "forbidden")
		}
		return next(c)
	}
}

type status struct {
	// NeedsOwner: nobody has signed up yet; the first account will own it.
	NeedsOwner bool     `json:"needs_owner"`
	Features   Features `json:"features"`
	Version    string   `json:"version"`
}

// Status - GET /instance, public: what the sign-in and sign-up pages offer.
func (s *Service) Status(c *echo.Context) error {
	hasOwner, err := ownerExists(s.DB)
	if err != nil {
		log.Println("Error reading instance status:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, status{NeedsOwner: !hasOwner, Features: s.Features, Version: s.Version})
}
