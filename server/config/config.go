// Package config holds process-wide, env-derived URLs with no other
// dependencies - split out on its own (rather than living in bank or auth,
// which both need it) so main.go's CORS setup, auth's cookie-security check,
// and bank's OAuth callback construction can all import it without any of
// the three needing to depend on each other for it.
package config

import (
	"os"
	"strings"
)

// FrontendURL is where the browser should be sent for a user-facing
// redirect (bank consent denial/error/success, etc) - always the single
// canonical origin, even when AllowedOrigins() lists more than one.
func FrontendURL() string {
	if u := os.Getenv("FRONTEND_URL"); u != "" {
		return u
	}
	return "http://localhost:3000"
}

// AllowedOrigins is the CORS allow-list (main.go). Comma-separated so a
// dev box can serve both http://localhost:3000 (desktop) and a LAN IP
// (phone/tablet on the same network) at once; defaults to FrontendURL()
// alone when unset.
func AllowedOrigins() []string {
	raw := os.Getenv("ALLOWED_ORIGINS")
	if raw == "" {
		return []string{FrontendURL()}
	}
	origins := strings.Split(raw, ",")
	for i, o := range origins {
		origins[i] = strings.TrimSpace(o)
	}
	return origins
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
