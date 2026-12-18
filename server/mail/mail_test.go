package mail

import "testing"

func TestParseSecurity(t *testing.T) {
	cases := []struct {
		value string
		port  int
		want  Security
	}{
		{"", 465, Implicit},
		{"", 587, StartTLS},
		{"", 25, StartTLS},
		{"off", 25, Plain},
		{" STARTTLS ", 465, StartTLS},
		{"implicit", 2465, Implicit},
	}
	for _, c := range cases {
		got, err := parseSecurity(c.value, c.port)
		if err != nil || got != c.want {
			t.Errorf("parseSecurity(%q, %d) = %q, %v; want %q", c.value, c.port, got, err, c.want)
		}
	}
	if _, err := parseSecurity("none", 25); err == nil {
		t.Error(`parseSecurity("none") succeeded, want an error`)
	}
}
