package user

import (
	"database/sql"
	"errors"
	"log"
	"net/http"
	"os"
	"strings"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/config"
	"github.com/devnyxie/relorum/oauth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

func oauthRedirectURI(provider string) string {
	return config.APIPublicURL() + "/auth/" + provider + "/callback"
}

// GoogleStart - GET /auth/google/start?flow=signup|signin&invite_code=...
func (s *Service) GoogleStart(c *echo.Context) error {
	if s.Google == nil {
		return c.JSON(503, "Google sign-in is not configured")
	}
	return s.oauthStart(c, s.Google)
}

// GoogleCallback - GET /auth/google/callback.
func (s *Service) GoogleCallback(c *echo.Context) error {
	if s.Google == nil {
		return c.JSON(503, "Google sign-in is not configured")
	}
	return s.oauthCallback(c, s.Google)
}

// GitHubStart - GET /auth/github/start?flow=signup|signin&invite_code=...
func (s *Service) GitHubStart(c *echo.Context) error {
	if s.GitHub == nil {
		return c.JSON(503, "GitHub sign-in is not configured")
	}
	return s.oauthStart(c, s.GitHub)
}

// GitHubCallback - GET /auth/github/callback.
func (s *Service) GitHubCallback(c *echo.Context) error {
	if s.GitHub == nil {
		return c.JSON(503, "GitHub sign-in is not configured")
	}
	return s.oauthCallback(c, s.GitHub)
}

// oauthStart is the entry point for both the sign-up and sign-in pages'
// "Continue with {Provider}" links, a plain top-level navigation (not a
// fetch) straight into the provider's consent screen, mirroring how the
// browser itself later lands back on oauthCallback. Shared across
// providers since nothing about it - state creation, the redirect - is
// provider-specific.
func (s *Service) oauthStart(c *echo.Context, provider oauth.Provider) error {
	flow := c.QueryParam("flow")
	if flow != "signup" && flow != "signin" {
		flow = "signin"
	}

	state, err := s.OAuth.CreateLoginRequest(oauth.LoginRequest{
		Provider:   provider.Name(),
		Flow:       flow,
		InviteCode: c.QueryParam("invite_code"),
	})
	if err != nil {
		log.Println("Error creating oauth login request:", err)
		return c.Redirect(http.StatusFound, config.FrontendURL()+"/signin?error=oauth_error")
	}

	return c.Redirect(http.StatusFound, provider.AuthURL(oauthRedirectURI(provider.Name()), state.String()))
}

// oauthCallback is where the person's browser lands after they approve
// (or deny) access at the provider. Always ends in a server-side redirect
// back to the frontend, never JSON - there's no script on this response
// to read one. The account-resolution decision itself lives in
// resolveOAuthUser, which has nothing to do with HTTP and is exercised
// directly in oauth_test.go.
func (s *Service) oauthCallback(c *echo.Context, provider oauth.Provider) error {
	failSignin := func() error {
		return c.Redirect(http.StatusFound, config.FrontendURL()+"/signin?error=oauth_failed")
	}

	if c.QueryParam("error") != "" {
		return failSignin()
	}

	code := c.QueryParam("code")
	stateStr := c.QueryParam("state")
	state, err := uuid.Parse(stateStr)
	if code == "" || err != nil {
		return failSignin()
	}

	req, err := s.OAuth.ConsumeLoginRequest(state)
	if err != nil {
		return failSignin()
	}

	accessToken, err := provider.Exchange(code, oauthRedirectURI(provider.Name()))
	if err != nil {
		log.Printf("Error exchanging %s auth code: %v", provider.Name(), err)
		return failSignin()
	}
	info, err := provider.FetchUserInfo(accessToken)
	if err != nil {
		log.Printf("Error fetching %s userinfo: %v", provider.Name(), err)
		return failSignin()
	}
	email := strings.ToLower(strings.TrimSpace(info.Email))
	if email == "" || !info.EmailVerified {
		return failSignin()
	}

	userID, outcome, err := resolveOAuthUser(s.DB, s.OAuth, provider.Name(), info.Subject, email, info.GivenName, info.FamilyName, req.Flow, req.InviteCode)
	if err != nil {
		log.Printf("Error resolving %s account: %v", provider.Name(), err)
		return failSignin()
	}
	switch outcome {
	case oauthNoAccount:
		// The sign-in page's button: creating a brand new account from
		// here (silently, with no invite check the person ever saw) would
		// let this provider route around the invite gate entirely.
		return c.Redirect(http.StatusFound, config.FrontendURL()+"/signin?error=oauth_no_account")
	case oauthInviteRequired:
		return c.Redirect(http.StatusFound, config.FrontendURL()+"/signup?error=oauth_invite_required")
	}

	token, err := s.Auth.CreateSession(userID)
	if err != nil {
		log.Println("Error creating session:", err)
		return failSignin()
	}
	c.SetCookie(auth.SessionCookie(token, int(auth.SessionDuration.Seconds())))

	return c.Redirect(http.StatusFound, config.FrontendURL()+"/")
}

// oauthOutcome is resolveOAuthUser's result: either it resolved to a real
// user, or the caller needs to redirect back to the frontend with a
// specific error instead of ever creating a session.
type oauthOutcome int

const (
	oauthResolved oauthOutcome = iota
	oauthNoAccount
	oauthInviteRequired
)

// resolveOAuthUser maps a verified provider identity to a user id,
// creating or linking an account as needed. This is the part of the OAuth
// callback that has nothing to do with HTTP - and where an account-
// linking bug would actually live - split out so it can be exercised
// directly against a real users table (see oauth_test.go) without
// mocking Google or GitHub's APIs.
//
// email must already be lower-cased, trimmed, and confirmed verified by
// the provider before calling this - an unverified email is never a safe
// key to link accounts on.
func resolveOAuthUser(db *sql.DB, oauthSvc *oauth.Service, provider, subject, email, firstName, lastName, flow, inviteCode string) (uuid.UUID, oauthOutcome, error) {
	userID, linked, err := oauthSvc.FindLinkedUser(provider, subject)
	if err != nil {
		return uuid.UUID{}, 0, err
	}
	if linked {
		return userID, oauthResolved, nil
	}

	// Not linked yet - an existing account (password, or another
	// provider) with the same, provider-verified email is the same
	// person, so link rather than error: the alternative (a second
	// account, or a hard failure) is worse for someone who signed up one
	// way first and is just trying this provider for the first time.
	var existingID uuid.UUID
	err = db.QueryRow("SELECT id FROM users WHERE email=$1", email).Scan(&existingID)
	switch {
	case err == nil:
		userID = existingID
	case errors.Is(err, sql.ErrNoRows):
		if flow != "signup" {
			return uuid.UUID{}, oauthNoAccount, nil
		}
		configuredInvite := os.Getenv("INVITE_CODE")
		if configuredInvite == "" || inviteCode != configuredInvite {
			return uuid.UUID{}, oauthInviteRequired, nil
		}
		userID, _, err = createUser(db, firstName, lastName, email, sql.NullString{})
		if errors.Is(err, ErrEmailTaken) {
			// Lost a race against a concurrent signup for this email
			// between the SELECT above and here - re-resolve rather than
			// fail outright.
			if lookupErr := db.QueryRow("SELECT id FROM users WHERE email=$1", email).Scan(&userID); lookupErr != nil {
				return uuid.UUID{}, 0, lookupErr
			}
		} else if err != nil {
			return uuid.UUID{}, 0, err
		}
	default:
		return uuid.UUID{}, 0, err
	}

	if err := oauthSvc.LinkAccount(userID, provider, subject); err != nil {
		return uuid.UUID{}, 0, err
	}
	return userID, oauthResolved, nil
}
