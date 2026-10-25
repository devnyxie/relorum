// Package emailaddr is the one place an email address typed by a person is
// normalized and checked, so every table stores the same canonical form.
package emailaddr

import (
	"errors"
	"net/mail"
	"strings"
	"unicode"
)

var ErrInvalid = errors.New("enter a valid email address")

const (
	maxLength      = 254 // RFC 5321 path limit
	maxLocalLength = 64
	maxLabelLength = 63
)

// Normalize is the canonical stored form: trimmed and lower-cased.
func Normalize(raw string) string {
	return strings.ToLower(strings.TrimSpace(raw))
}

// Parse normalizes raw and accepts only a bare, deliverable-looking
// address: no display name, quoting, comments or IP-literal domains.
func Parse(raw string) (string, error) {
	email := Normalize(raw)
	if email == "" || len(email) > maxLength || strings.ContainsAny(email, "\"()<>[]\\,; \t") {
		return "", ErrInvalid
	}
	if addr, err := mail.ParseAddress(email); err != nil || addr.Name != "" || addr.Address != email {
		return "", ErrInvalid
	}
	at := strings.LastIndexByte(email, '@')
	local, domain := email[:at], email[at+1:]
	if len(local) > maxLocalLength || !validDomain(domain) {
		return "", ErrInvalid
	}
	return email, nil
}

func validDomain(domain string) bool {
	labels := strings.Split(domain, ".")
	if len(labels) < 2 || len([]rune(labels[len(labels)-1])) < 2 {
		return false
	}
	for _, label := range labels {
		if label == "" || len(label) > maxLabelLength || label[0] == '-' || label[len(label)-1] == '-' {
			return false
		}
		for _, r := range label {
			if r != '-' && !unicode.IsLetter(r) && !unicode.IsDigit(r) {
				return false
			}
		}
	}
	return true
}
