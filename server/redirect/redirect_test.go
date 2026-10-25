package redirect

import "testing"

func TestSafePath(t *testing.T) {
	cases := map[string]string{
		"/setup/bank":          "/setup/bank",
		"/settings/bank?x=1":   "/settings/bank?x=1",
		"":                     "",
		"https://evil.example": "",
		"//evil.example":       "",
		"/\\evil.example":      "",
		"setup":                "",
	}
	for in, want := range cases {
		if got := SafePath(in); got != want {
			t.Errorf("SafePath(%q) = %q, want %q", in, got, want)
		}
	}
}
