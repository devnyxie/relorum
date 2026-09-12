package oauth

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

// GitHubClient talks to GitHub's OAuth + REST API directly over HTTPS,
// same shape as GoogleClient: authorization-code exchange, then the
// authenticated user's profile.
type GitHubClient struct {
	ClientID     string
	ClientSecret string
	HTTPClient   *http.Client
}

func NewGitHubClientFromEnv() (*GitHubClient, error) {
	clientID := os.Getenv("GITHUB_CLIENT_ID")
	clientSecret := os.Getenv("GITHUB_CLIENT_SECRET")
	if clientID == "" || clientSecret == "" {
		return nil, fmt.Errorf("GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET are not set")
	}
	return &GitHubClient{
		ClientID:     clientID,
		ClientSecret: clientSecret,
		HTTPClient:   &http.Client{Timeout: 15 * time.Second},
	}, nil
}

func (g *GitHubClient) Name() string { return "github" }

// AuthURL builds the URL to send the browser to. redirectURI must exactly
// match one of the "Authorization callback URLs" registered for this
// client in GitHub's OAuth App settings. user:email is the only scope
// needed: it also covers reading the profile fields on /user.
func (g *GitHubClient) AuthURL(redirectURI, state string) string {
	q := url.Values{
		"client_id":    {g.ClientID},
		"redirect_uri": {redirectURI},
		"scope":        {"user:email"},
		"state":        {state},
	}
	return "https://github.com/login/oauth/authorize?" + q.Encode()
}

// Exchange trades an authorization code for an access token. GitHub
// defaults to a form-encoded response body; the Accept header switches it
// to JSON like every other endpoint here.
func (g *GitHubClient) Exchange(code, redirectURI string) (string, error) {
	form := url.Values{
		"client_id":     {g.ClientID},
		"client_secret": {g.ClientSecret},
		"code":          {code},
		"redirect_uri":  {redirectURI},
	}
	req, err := http.NewRequest("POST", "https://github.com/login/oauth/access_token", strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")

	resp, err := g.HTTPClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", err
	}
	if resp.StatusCode != 200 {
		return "", fmt.Errorf("github token exchange failed (%d): %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var out struct {
		AccessToken      string `json:"access_token"`
		Error            string `json:"error"`
		ErrorDescription string `json:"error_description"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		return "", err
	}
	if out.AccessToken == "" {
		if out.Error != "" {
			return "", fmt.Errorf("github token exchange failed: %s: %s", out.Error, out.ErrorDescription)
		}
		return "", fmt.Errorf("github token exchange returned no access_token")
	}
	return out.AccessToken, nil
}

// githubUserAgent is required on every GitHub API request - requests
// without one are rejected outright.
const githubUserAgent = "relorum"

func (g *GitHubClient) authedRequest(method, rawURL, accessToken string) (*http.Request, error) {
	req, err := http.NewRequest(method, rawURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", githubUserAgent)
	return req, nil
}

type githubUser struct {
	ID    int64  `json:"id"`
	Login string `json:"login"`
	Name  string `json:"name"`
}

type githubEmail struct {
	Email    string `json:"email"`
	Primary  bool   `json:"primary"`
	Verified bool   `json:"verified"`
}

// FetchUserInfo hits /user for the profile, then /user/emails for the
// verified primary address: /user only includes an email when the person
// has chosen to make one public, so relying on it alone would silently
// break sign-in for anyone with a private email.
func (g *GitHubClient) FetchUserInfo(accessToken string) (UserInfo, error) {
	req, err := g.authedRequest("GET", "https://api.github.com/user", accessToken)
	if err != nil {
		return UserInfo{}, err
	}
	resp, err := g.HTTPClient.Do(req)
	if err != nil {
		return UserInfo{}, err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return UserInfo{}, err
	}
	if resp.StatusCode != 200 {
		return UserInfo{}, fmt.Errorf("github user fetch failed (%d): %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var u githubUser
	if err := json.Unmarshal(body, &u); err != nil {
		return UserInfo{}, err
	}
	if u.ID == 0 {
		return UserInfo{}, fmt.Errorf("github user fetch missing id")
	}

	email, verified, err := g.primaryVerifiedEmail(accessToken)
	if err != nil {
		return UserInfo{}, err
	}

	given, family := splitDisplayName(u.Name)
	if given == "" {
		given = u.Login
	}
	return UserInfo{
		Subject:       strconv.FormatInt(u.ID, 10),
		Email:         email,
		EmailVerified: verified,
		GivenName:     given,
		FamilyName:    family,
	}, nil
}

// primaryVerifiedEmail returns the account's primary address and whether
// GitHub has verified it - never a secondary or unverified one, since
// that's the only address account-linking can safely trust.
func (g *GitHubClient) primaryVerifiedEmail(accessToken string) (email string, verified bool, err error) {
	req, err := g.authedRequest("GET", "https://api.github.com/user/emails", accessToken)
	if err != nil {
		return "", false, err
	}
	resp, err := g.HTTPClient.Do(req)
	if err != nil {
		return "", false, err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", false, err
	}
	if resp.StatusCode != 200 {
		return "", false, fmt.Errorf("github emails fetch failed (%d): %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var emails []githubEmail
	if err := json.Unmarshal(body, &emails); err != nil {
		return "", false, err
	}
	for _, e := range emails {
		if e.Primary {
			return e.Email, e.Verified, nil
		}
	}
	return "", false, nil
}

// splitDisplayName divides a GitHub display name (a single free-text
// field) into given/family the way the users table expects - best-effort,
// since GitHub never asks for these separately.
func splitDisplayName(name string) (given, family string) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", ""
	}
	parts := strings.SplitN(name, " ", 2)
	if len(parts) == 1 {
		return parts[0], ""
	}
	return parts[0], parts[1]
}
