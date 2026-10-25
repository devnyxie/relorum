package user

import (
	"strings"
	"testing"
)

func TestValidateNewPassword(t *testing.T) {
	cases := []struct {
		password, email string
		want            error
	}{
		{"short1", "", errPasswordShort},
		{"onlyletters", "", errPasswordMix},
		{"1234567890", "", errPasswordMix},
		{strings.Repeat("ż", 36) + "1", "", errPasswordLong}, // 37 runes, 73 bytes
		{"Anna1@example.com", "anna1@example.com", errPasswordIsEmail},
		{"correct horse 1", "anna@example.com", nil},
		{"zażółćgęślą9", "", nil},
	}
	for _, c := range cases {
		if got := validateNewPassword(c.password, c.email); got != c.want {
			t.Errorf("validateNewPassword(%q) = %v, want %v", c.password, got, c.want)
		}
	}
}

func TestParseNames(t *testing.T) {
	if first, last, err := parseNames("  Anna ", " Nowak "); err != nil || first != "Anna" || last != "Nowak" {
		t.Fatalf("parseNames trims: got %q %q %v", first, last, err)
	}
	for _, c := range []struct {
		first, last string
		want        error
	}{
		{"   ", "Nowak", errFirstName},
		{strings.Repeat("a", 101), "", errNameLong},
		{"Anna", strings.Repeat("b", 101), errNameLong},
		{"An\x00na", "", errNameChars},
		{"Anna", "No‎wak", errNameChars},
	} {
		if _, _, err := parseNames(c.first, c.last); err != c.want {
			t.Errorf("parseNames(%q, %q) = %v, want %v", c.first, c.last, err, c.want)
		}
	}
}

func TestProviderNames(t *testing.T) {
	first, last := providerNames("", "", "jan.kowalski@example.com")
	if first != "jan.kowalski" || last != "" {
		t.Errorf("empty profile falls back to the email: got %q %q", first, last)
	}
	first, _ = providerNames(strings.Repeat("a", 150), "", "a@b.co")
	if len(first) != maxNameLength {
		t.Errorf("long name truncated to %d, got %d", maxNameLength, len(first))
	}
}
