package user

import (
	"errors"
	"strings"
	"unicode"
	"unicode/utf8"
)

// The rules a person's typed account details must meet. The frontend
// mirrors them in lib/password-policy.ts and lib/account-fields.ts; the
// users table CHECKs are the backstop.

const (
	minPasswordLength = 10
	// bcrypt ignores anything past 72 bytes, and x/crypto refuses it.
	maxPasswordBytes = 72
	maxNameLength    = 100
)

var (
	errPasswordShort   = errors.New("password must be at least 10 characters")
	errPasswordLong    = errors.New("password is too long")
	errPasswordMix     = errors.New("password must include a letter and a number")
	errPasswordIsEmail = errors.New("password can't be your email")
	errFirstName       = errors.New("first name is required")
	errNameLong        = errors.New("names can be at most 100 characters")
	errNameChars       = errors.New("names can't contain control characters")
)

func validateNewPassword(password, email string) error {
	switch {
	case utf8.RuneCountInString(password) < minPasswordLength:
		return errPasswordShort
	case len(password) > maxPasswordBytes:
		return errPasswordLong
	case !strings.ContainsFunc(password, unicode.IsLetter) || !strings.ContainsFunc(password, unicode.IsDigit):
		return errPasswordMix
	case email != "" && strings.EqualFold(strings.TrimSpace(password), email):
		return errPasswordIsEmail
	}
	return nil
}

// parseNames trims both names and checks them; the first is required.
func parseNames(first, last string) (string, string, error) {
	first, last = strings.TrimSpace(first), strings.TrimSpace(last)
	if first == "" {
		return "", "", errFirstName
	}
	for _, name := range []string{first, last} {
		if utf8.RuneCountInString(name) > maxNameLength {
			return "", "", errNameLong
		}
		if strings.ContainsFunc(name, isControl) {
			return "", "", errNameChars
		}
	}
	return first, last, nil
}

// providerNames fits a provider's profile into the same rules instead of
// refusing it: nobody typed it, so there's nothing to show an error to.
func providerNames(first, last, email string) (string, string) {
	clean := func(s string) string {
		s = strings.TrimSpace(strings.Map(func(r rune) rune {
			if isControl(r) {
				return -1
			}
			return r
		}, s))
		if r := []rune(s); len(r) > maxNameLength {
			s = strings.TrimSpace(string(r[:maxNameLength]))
		}
		return s
	}
	first, last = clean(first), clean(last)
	if first == "" {
		first = clean(email[:max(strings.IndexByte(email, '@'), 0)])
	}
	if first == "" {
		first = "Friend"
	}
	return first, last
}

func isControl(r rune) bool {
	return unicode.IsControl(r) || unicode.Is(unicode.Cf, r)
}
