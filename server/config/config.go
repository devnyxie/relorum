// Package config is the one setting every part of the server shares: the
// address people open Relorum at. The web app serves the API under /api on
// that same origin, so there is nothing else to configure.
package config

import (
	"os"
	"strings"
)

// PublicURL is where people open this Relorum, without a trailing slash -
// e.g. https://money.example.com. Bank and sign-in providers redirect back
// to it, so it must be exactly what's registered with them.
func PublicURL() string {
	if u := strings.TrimRight(os.Getenv("PUBLIC_URL"), "/"); u != "" {
		return u
	}
	return "http://localhost:3000"
}

// APIURL is the API as the browser and redirect-based providers reach it.
func APIURL() string {
	return PublicURL() + "/api"
}

// Secure: cookies need the Secure flag whenever the public address is HTTPS.
func Secure() bool {
	return strings.HasPrefix(PublicURL(), "https://")
}
