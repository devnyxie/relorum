// Package config holds process-wide, env-derived URLs with no other
// dependencies - split out on its own (rather than living in bank or auth,
// which both need it) so main.go's CORS setup, auth's cookie-security check,
// and bank's OAuth callback construction can all import it without any of
// the three needing to depend on each other for it.
package config

import "os"

// FrontendURL is where the browser should be sent for a user-facing
// redirect (bank consent denial/error/success, etc).
func FrontendURL() string {
	if u := os.Getenv("FRONTEND_URL"); u != "" {
		return u
	}
	return "http://localhost:3000"
}

// APIPublicURL is this server's own publicly reachable base URL - used to
// build the Enable Banking OAuth callback URL, and to decide whether the
// session cookie needs Secure set (see server/auth's cookieSecure).
func APIPublicURL() string {
	if u := os.Getenv("API_PUBLIC_URL"); u != "" {
		return u
	}
	return "http://localhost:8090"
}
