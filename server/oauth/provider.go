package oauth

// Provider is a third-party identity source - GoogleClient and
// GitHubClient both implement it, so the account-linking logic in
// server/user/oauth.go is written once, against this interface, instead
// of once per provider.
type Provider interface {
	// Name is also the value stored in oauth_accounts.provider and used
	// to build /auth/{name}/start and /auth/{name}/callback.
	Name() string
	AuthURL(redirectURI, state string) string
	Exchange(code, redirectURI string) (string, error)
	FetchUserInfo(accessToken string) (UserInfo, error)
}

// UserInfo is the subset of a provider's identity that account linking
// actually needs, normalized so server/user/oauth.go never branches on
// which provider it came from.
type UserInfo struct {
	Subject       string
	Email         string
	EmailVerified bool
	GivenName     string
	FamilyName    string
}
