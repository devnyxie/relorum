// Package oauth is the provider-agnostic half of third-party sign-in:
// the state round-trip (oauth_login_requests), the identity links
// (oauth_accounts), and the Provider interface both provider-specific
// HTTP clients (google.go, github.go) implement. server/user's handlers
// own the actual signup/login decisions, since only user.Service can
// create or look up a User.
package oauth

import (
	"database/sql"
	"fmt"
	"time"

	"github.com/google/uuid"
)

// loginRequestTTL bounds how long a state token is valid for - long
// enough to cover a real person picking their Google account and
// approving consent, short enough that a stale, unconsumed row is never
// mistaken for a live one.
const loginRequestTTL = 10 * time.Minute

type Service struct {
	DB *sql.DB
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
}

// LoginRequest is what CreateLoginRequest carries across the redirect to
// the provider and back.
type LoginRequest struct {
	Provider   string
	Flow       string // "signup" or "signin" - see ConsumeLoginRequest
	InviteCode string
}

func (s *Service) CreateLoginRequest(req LoginRequest) (uuid.UUID, error) {
	state, err := uuid.NewRandom()
	if err != nil {
		return uuid.UUID{}, err
	}
	_, err = s.DB.Exec(
		"INSERT INTO oauth_login_requests (state, provider, flow, invite_code, created_at) VALUES ($1, $2, $3, $4, $5)",
		state, req.Provider, req.Flow, nullIfEmpty(req.InviteCode), time.Now().UTC(),
	)
	if err != nil {
		return uuid.UUID{}, err
	}
	return state, nil
}

// ConsumeLoginRequest reads and deletes a state row - one-time use, like a
// nonce. Returns an error if the state is unknown or has expired, which
// the caller should treat identically (never leak which).
func (s *Service) ConsumeLoginRequest(state uuid.UUID) (LoginRequest, error) {
	var req LoginRequest
	var inviteCode sql.NullString
	var createdAt time.Time
	err := s.DB.QueryRow(
		"SELECT provider, flow, invite_code, created_at FROM oauth_login_requests WHERE state=$1",
		state,
	).Scan(&req.Provider, &req.Flow, &inviteCode, &createdAt)
	if err != nil {
		return LoginRequest{}, fmt.Errorf("unknown oauth state: %w", err)
	}
	req.InviteCode = inviteCode.String

	_, _ = s.DB.Exec("DELETE FROM oauth_login_requests WHERE state=$1", state)

	if time.Since(createdAt) > loginRequestTTL {
		return LoginRequest{}, fmt.Errorf("oauth state expired")
	}
	return req, nil
}

// FindLinkedUser looks up a user already linked to this provider identity.
func (s *Service) FindLinkedUser(provider, subject string) (uuid.UUID, bool, error) {
	var userID uuid.UUID
	err := s.DB.QueryRow(
		"SELECT user_id FROM oauth_accounts WHERE provider=$1 AND provider_subject=$2",
		provider, subject,
	).Scan(&userID)
	if err == sql.ErrNoRows {
		return uuid.UUID{}, false, nil
	}
	if err != nil {
		return uuid.UUID{}, false, err
	}
	return userID, true, nil
}

// LinkAccount attaches a provider identity to an existing user - either a
// freshly created one, or an existing password account being linked on
// first Google/GitHub sign-in with a matching email.
func (s *Service) LinkAccount(userID uuid.UUID, provider, subject string) error {
	id, err := uuid.NewRandom()
	if err != nil {
		return err
	}
	_, err = s.DB.Exec(
		"INSERT INTO oauth_accounts (id, user_id, provider, provider_subject, created_at) VALUES ($1, $2, $3, $4, $5)",
		id, userID, provider, subject, time.Now().UTC(),
	)
	return err
}

func nullIfEmpty(s string) sql.NullString {
	return sql.NullString{String: s, Valid: s != ""}
}
