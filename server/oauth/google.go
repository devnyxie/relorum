package oauth

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

// GoogleClient talks to Google's OAuth2 + OpenID Connect endpoints
// directly over HTTPS (authorization-code exchange, then the userinfo
// endpoint) rather than pulling in a JWKS/ID-token-verification library -
// the access token itself is the credential for that last call, so there's
// no signature to verify locally.
type GoogleClient struct {
	ClientID     string
	ClientSecret string
	HTTPClient   *http.Client
}

func NewGoogleClientFromEnv() (*GoogleClient, error) {
	clientID := os.Getenv("GOOGLE_CLIENT_ID")
	clientSecret := os.Getenv("GOOGLE_CLIENT_SECRET")
	if clientID == "" || clientSecret == "" {
		return nil, fmt.Errorf("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not set")
	}
	return &GoogleClient{
		ClientID:     clientID,
		ClientSecret: clientSecret,
		HTTPClient:   &http.Client{Timeout: 15 * time.Second},
	}, nil
}

func (g *GoogleClient) Name() string { return "google" }

// AuthURL builds the URL to send the browser to. redirectURI must exactly
// match one of the "Authorized redirect URIs" registered for this client
// in Google Cloud Console.
func (g *GoogleClient) AuthURL(redirectURI, state string) string {
	q := url.Values{
		"client_id":     {g.ClientID},
		"redirect_uri":  {redirectURI},
		"response_type": {"code"},
		"scope":         {"openid email profile"},
		"state":         {state},
		// Every sign-in re-shows the account chooser instead of silently
		// reusing whichever Google account last authorized this app.
		"prompt": {"select_account"},
	}
	return "https://accounts.google.com/o/oauth2/v2/auth?" + q.Encode()
}

// Exchange trades an authorization code for an access token.
func (g *GoogleClient) Exchange(code, redirectURI string) (string, error) {
	form := url.Values{
		"client_id":     {g.ClientID},
		"client_secret": {g.ClientSecret},
		"code":          {code},
		"grant_type":    {"authorization_code"},
		"redirect_uri":  {redirectURI},
	}
	resp, err := g.HTTPClient.PostForm("https://oauth2.googleapis.com/token", form)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", err
	}
	if resp.StatusCode != 200 {
		return "", fmt.Errorf("google token exchange failed (%d): %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var out struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		return "", err
	}
	if out.AccessToken == "" {
		return "", fmt.Errorf("google token exchange returned no access_token")
	}
	return out.AccessToken, nil
}

// googleUserInfo is the subset of Google's OpenID userinfo response this
// app actually uses, before it's normalized into the provider-agnostic
// UserInfo.
type googleUserInfo struct {
	Subject       string `json:"sub"`
	Email         string `json:"email"`
	EmailVerified bool   `json:"email_verified"`
	GivenName     string `json:"given_name"`
	FamilyName    string `json:"family_name"`
}

func (g *GoogleClient) FetchUserInfo(accessToken string) (UserInfo, error) {
	req, err := http.NewRequest("GET", "https://www.googleapis.com/oauth2/v3/userinfo", nil)
	if err != nil {
		return UserInfo{}, err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)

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
		return UserInfo{}, fmt.Errorf("google userinfo failed (%d): %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var info googleUserInfo
	if err := json.Unmarshal(body, &info); err != nil {
		return UserInfo{}, err
	}
	if info.Subject == "" || info.Email == "" {
		return UserInfo{}, fmt.Errorf("google userinfo missing sub/email")
	}
	return UserInfo{
		Subject:       info.Subject,
		Email:         info.Email,
		EmailVerified: info.EmailVerified,
		GivenName:     info.GivenName,
		FamilyName:    info.FamilyName,
	}, nil
}
