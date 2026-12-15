package merchants

import "testing"

func TestCardRailSpellings(t *testing.T) {
	patterns := LoadMerchantPatterns()
	cases := []struct{ counterparty, description, want string }{
		{"UBER * EATS PENDING", "DOP. MC 400000******0000 PŁATNOŚĆ KARTĄ 56.68 PLN  UBER   *EATS HELP.UBER.COM TRANSAKCJA KARTĄ", "Dining"},
		{"UBER * PENDING", "DOP. MC 400000******0000 PŁATNOŚĆ KARTĄ 16.18 PLN  UBER   *TRIP HELP.UBER.COM TRANSAKCJA KARTĄ", "Transport"},
		{"UBER *TRIP", "DOP. MC 400000******0000 PŁATNOŚĆ KARTĄ 39.55 PLN  UBER   *TRIP AMSTERDAM TRANSAKCJA KARTĄ", "Transport"},
		{"UBER *ONE MEMBERSHIP U", "DOP. MC 400000******0000 PŁATNOŚĆ KARTĄ 12.99 PLN  UBER *ONE MEMBERSHIP U Amsterdam TRANSAKCJA KARTĄ", "Bills & Subscriptions"},
		{"HELP.HBOMAX.COM", "DOP. MC 400000******0000 PŁATNOŚĆ KARTĄ 39.99 PLN  HELP.HBOMAX.COM PRAGUE TRANSAKCJA KARTĄ", "Entertainment"},
	}
	for _, c := range cases {
		if got, _, _ := Categorize(patterns, c.counterparty, c.description, "DBIT"); got != c.want {
			t.Errorf("%s: got %q, want %q", c.counterparty, got, c.want)
		}
	}
}

func TestMatchText(t *testing.T) {
	for in, want := range map[string]string{"uber   *eats": "UBER EATS", "UBER * EATS": "UBER EATS", " a  b ": "A B"} {
		if got := MatchText(in); got != want {
			t.Errorf("MatchText(%q) = %q, want %q", in, got, want)
		}
	}
}
