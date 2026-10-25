package emailaddr

import (
	"strings"
	"testing"
)

func TestParse(t *testing.T) {
	valid := map[string]string{
		"anna@example.com":           "anna@example.com",
		"  Anna.Nowak@Example.COM  ": "anna.nowak@example.com",
		"a+tag@mail.example.co.uk":   "a+tag@mail.example.co.uk",
		"jan@łódź.pl":                "jan@łódź.pl",
		"o'brien@example.ie":         "o'brien@example.ie",
	}
	for in, want := range valid {
		got, err := Parse(in)
		if err != nil || got != want {
			t.Errorf("Parse(%q) = %q, %v; want %q", in, got, err, want)
		}
	}

	invalid := []string{
		"",
		"anna",
		"anna@",
		"@example.com",
		"anna@example",
		"anna@example.c",
		"anna@@example.com",
		"anna@exa mple.com",
		"anna nowak@example.com",
		"Anna <anna@example.com>",
		`"anna"@example.com`,
		"anna@[127.0.0.1]",
		"anna@-example.com",
		"anna@example-.com",
		"anna@example..com",
		".anna@example.com",
		"anna.@example.com",
		"anna@example.com.",
		strings.Repeat("a", 65) + "@example.com",
		"a@" + strings.Repeat("b", 250) + ".com",
	}
	for _, in := range invalid {
		if got, err := Parse(in); err == nil {
			t.Errorf("Parse(%q) = %q, want error", in, got)
		}
	}
}
