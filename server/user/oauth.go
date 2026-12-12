package user

import (
	"database/sql"
	"errors"
	"log"
	"net/http"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/config"
	"github.com/devnyxie/relorum/instance"
	"github.com/devnyxie/relorum/emailaddr"
	"github.com/devnyxie/relorum/oauth"
	"github.com/devnyxie/relorum/redirect"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

func oauthRedirectURI(provider string) string {
	return config.APIPublicURL() + "/auth/" + provider + "/callback"
}

// GoogleStart - GET /auth/google/start?flow=signup|signin&invite=...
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

// GitHubStart - GET /auth/github/start?flow=signup|signin&invite=...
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

const accountSettingsPath = "/settings/account"

// oauthStart is the entry point for "Continue with {Provider}" (flow
// signup/signin) and Settings' "Connect" (flow link), a plain top-level
// navigation straight into the provider's consent screen. Linking needs a
// recent sign-in: a stolen session must not be able to attach its own
// login to someone else's account.
func (s *Service) oauthStart(c *echo.Context, provider oauth.Provider) error {
	flow := c.QueryParam("flow")
	if flow != "signup" && flow != "signin" && flow != "link" {
		flow = "signin"
	}
	req := oauth.LoginRequest{
		Provider:   provider.Name(),
		Flow:       flow,
		Invite:     c.QueryParam("invite"),
		ReturnTo:   redirect.SafePath(c.QueryParam("return_to")),
	}
	if flow == "signup" {
		req.Currency, req.Timezone, req.Country = c.QueryParam("currency"), c.QueryParam("timezone"), c.QueryParam("country")
	}
	if flow == "link" {
		userID, age, err := s.Auth.CurrentSession(c)
		if err != nil {
			return c.Redirect(http.StatusFound, config.FrontendURL()+"/signin")
		}
		if age > RecentSignIn {
			return c.Redirect(http.StatusFound, config.FrontendURL()+accountSettingsPath+"?error=reauth_required&provider="+provider.Name())
		}
		req.UserID = uuid.NullUUID{UUID: userID, Valid: true}
	}

	state, err := s.OAuth.CreateLoginRequest(req)
	if err != nil {
		log.Println("Error creating oauth login request:", err)
		return c.Redirect(http.StatusFound, config.FrontendURL()+"/signin?error=oauth_error")
	}

	return c.Redirect(http.StatusFound, provider.AuthURL(oauthRedirectURI(provider.Name()), state.String()))
}

// oauthCallback is where the person's browser lands after they approve
// (or deny) access at the provider. Always ends in a server-side redirect
// back to the frontend, never JSON - there's no script on this response
// to read one. The account decisions themselves live in resolveOAuthUser
// and linkProvider, which have nothing to do with HTTP and are exercised
// directly in oauth_test.go.
func (s *Service) oauthCallback(c *echo.Context, provider oauth.Provider) error {
	redirect := func(path string) error {
		return c.Redirect(http.StatusFound, config.FrontendURL()+path)
	}
	failSignin := func() error { return redirect("/signin?error=oauth_failed") }

	state, err := uuid.Parse(c.QueryParam("state"))
	if err != nil {
		return failSignin()
	}
	req, err := s.OAuth.ConsumeLoginRequest(state)
	if err != nil {
		return failSignin()
	}
	fail := failSignin
	if req.Flow == "link" {
		fail = func() error { return redirect(accountSettingsPath + "?error=link_failed") }
	}

	code := c.QueryParam("code")
	if c.QueryParam("error") != "" || code == "" {
		return fail()
	}
	accessToken, err := provider.Exchange(code, oauthRedirectURI(provider.Name()))
	if err != nil {
		log.Printf("Error exchanging %s auth code: %v", provider.Name(), err)
		return fail()
	}
	info, err := provider.FetchUserInfo(accessToken)
	if err != nil {
		log.Printf("Error fetching %s userinfo: %v", provider.Name(), err)
		return fail()
	}

	if req.Flow == "link" {
		if !req.UserID.Valid {
			return fail()
		}
		switch err := linkProvider(s.DB, s.OAuth, req.UserID.UUID, provider.Name(), info.Subject); {
		case errors.Is(err, errIdentityTaken):
			return redirect(accountSettingsPath + "?error=oauth_taken&provider=" + provider.Name())
		case errors.Is(err, errProviderLinked):
			return redirect(accountSettingsPath + "?error=oauth_already_linked&provider=" + provider.Name())
		case err != nil:
			log.Printf("Error linking %s account: %v", provider.Name(), err)
			return fail()
		}
		return redirect(accountSettingsPath + "?linked=" + provider.Name())
	}

	email := emailaddr.Normalize(info.Email)
	if email == "" || !info.EmailVerified {
		return failSignin()
	}

	userID, outcome, err := resolveOAuthUser(s.DB, s.OAuth, s.Auth, provider.Name(), info.Subject, email, info.GivenName, info.FamilyName, req.Flow, req.Invite, Region{Currency: req.Currency, Timezone: req.Timezone, Country: req.Country})
	if err != nil {
		log.Printf("Error resolving %s account: %v", provider.Name(), err)
		return failSignin()
	}
	switch outcome {
	case oauthNoAccount:
		// The sign-in page's button: creating a brand new account from
		// here (silently, with no invite check the person ever saw) would
		// let this provider route around the invite gate entirely.
		return redirect("/signin?error=oauth_no_account")
	case oauthInviteRequired:
		return redirect("/signup?error=oauth_invite_required")
	}

	token, err := s.Auth.CreateSession(userID)
	if err != nil {
		log.Println("Error creating session:", err)
		return failSignin()
	}
	c.SetCookie(auth.SessionCookie(token, int(auth.SessionDuration.Seconds())))

	if req.ReturnTo != "" {
		return redirect(req.ReturnTo)
	}
	return redirect("/")
}

var (
	errIdentityTaken  = errors.New("this login already belongs to another account")
	errProviderLinked = errors.New("a different login from this provider is already linked")
)

// linkProvider attaches a provider identity to a signed-in user. Linking
// the same identity again is a no-op; one owned by another account, or a
// second identity at a provider the user already has, is refused.
func linkProvider(db *sql.DB, oauthSvc *oauth.Service, userID uuid.UUID, provider, subject string) error {
	owner, linked, err := oauthSvc.FindLinkedUser(provider, subject)
	if err != nil {
		return err
	}
	if linked {
		if owner == userID {
			return nil
		}
		return errIdentityTaken
	}
	var hasProvider bool
	if err := db.QueryRow(
		`SELECT EXISTS(SELECT 1 FROM oauth_accounts WHERE user_id=$1 AND provider=$2)`, userID, provider,
	).Scan(&hasProvider); err != nil {
		return err
	}
	if hasProvider {
		return errProviderLinked
	}
	return oauthSvc.LinkAccount(userID, provider, subject)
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
func resolveOAuthUser(db *sql.DB, oauthSvc *oauth.Service, authSvc *auth.Service, provider, subject, email, firstName, lastName, flow, invite string, region Region) (uuid.UUID, oauthOutcome, error) {
	userID, linked, err := oauthSvc.FindLinkedUser(provider, subject)
	if err != nil {
		return uuid.UUID{}, 0, err
	}
	if linked {
		return userID, oauthResolved, nil
	}

	// Not linked yet - an existing account with the same, provider-verified
	// email is the same person, so link rather than error.
	var existingID uuid.UUID
	var verified bool
	err = db.QueryRow("SELECT id, email_verified_at IS NOT NULL FROM users WHERE email=$1", email).Scan(&existingID, &verified)
	switch {
	case err == nil:
		userID = existingID
		if !verified {
			// A password signup that never proved this address: the provider
			// just did, so whoever chose that password may not be its owner.
			if err := claimUnverifiedAccount(db, authSvc, userID); err != nil {
				return uuid.UUID{}, 0, err
			}
		}
	case errors.Is(err, sql.ErrNoRows):
		if flow != "signup" {
			return uuid.UUID{}, oauthNoAccount, nil
		}
		firstName, lastName = providerNames(firstName, lastName, email)
		userID, err = createUser(db, firstName, lastName, email, sql.NullString{}, true, invite)
		if errors.Is(err, instance.ErrInviteRequired) {
			return uuid.UUID{}, oauthInviteRequired, nil
		}
		if errors.Is(err, ErrEmailTaken) {
			// Lost a race against a concurrent signup for this email
			// between the SELECT above and here - re-resolve rather than
			// fail outright.
			if lookupErr := db.QueryRow("SELECT id FROM users WHERE email=$1", email).Scan(&userID); lookupErr != nil {
				return uuid.UUID{}, 0, lookupErr
			}
		} else if err != nil {
			return uuid.UUID{}, 0, err
		} else if err := applyRegion(db, userID, region); err != nil {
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

// claimUnverifiedAccount hands an unverified account to the person who
// just proved its email: the unproven password and every session go.
func claimUnverifiedAccount(db *sql.DB, authSvc *auth.Service, userID uuid.UUID) error {
	if _, err := db.Exec(
		`UPDATE users SET email_verified_at=now(), password_hash=NULL WHERE id=$1`, userID,
	); err != nil {
		return err
	}
	return authSvc.DeleteAllSessions(userID)
}
