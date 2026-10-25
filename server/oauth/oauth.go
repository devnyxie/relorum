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
	Flow       string // "signup", "signin" or "link" - see ConsumeLoginRequest
	InviteCode string
	// The signed-in user adding this provider (flow "link" only).
	UserID uuid.NullUUID
	// A frontend path to land on instead of the home page.
	ReturnTo string
	// The browser's region (flow "signup" only), for the new account.
	Currency, Timezone, Country string
}

func (s *Service) CreateLoginRequest(req LoginRequest) (uuid.UUID, error) {
	state, err := uuid.NewRandom()
	if err != nil {
		return uuid.UUID{}, err
	}
	_, err = s.DB.Exec(
		`INSERT INTO oauth_login_requests (state, provider, flow, invite_code, user_id, return_to, currency, timezone, country, created_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
		state, req.Provider, req.Flow, nullIfEmpty(req.InviteCode), req.UserID, nullIfEmpty(req.ReturnTo),
		nullIfEmpty(req.Currency), nullIfEmpty(req.Timezone), nullIfEmpty(req.Country), time.Now().UTC(),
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
	var inviteCode, returnTo, currency, timezone, country sql.NullString
	var createdAt time.Time
	err := s.DB.QueryRow(
		"SELECT provider, flow, invite_code, user_id, return_to, currency, timezone, country, created_at FROM oauth_login_requests WHERE state=$1",
		state,
	).Scan(&req.Provider, &req.Flow, &inviteCode, &req.UserID, &returnTo, &currency, &timezone, &country, &createdAt)
	if err != nil {
		return LoginRequest{}, fmt.Errorf("unknown oauth state: %w", err)
	}
	req.InviteCode = inviteCode.String
	req.ReturnTo = returnTo.String
	req.Currency, req.Timezone, req.Country = currency.String, timezone.String, country.String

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

// LinkAccount attaches a provider identity to an existing user - a freshly
// created one, an existing account signing in with a matching verified
// email, or the signed-in user connecting it from Settings.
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

// UnlinkAccount removes a user's identity at one provider.
func (s *Service) UnlinkAccount(userID uuid.UUID, provider string) (bool, error) {
	res, err := s.DB.Exec("DELETE FROM oauth_accounts WHERE user_id=$1 AND provider=$2", userID, provider)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n > 0, err
}

func nullIfEmpty(s string) sql.NullString {
	return sql.NullString{String: s, Valid: s != ""}
}
