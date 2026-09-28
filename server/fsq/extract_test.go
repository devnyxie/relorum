package fsq

import "testing"

// Real transaction shapes pulled from the dev DB during investigation of
// why these three stayed Uncategorized - see
// docs/payment-categorization-limits.md-style analysis in the plan this
// fix came from. knownLocalities below is a small stand-in for the real
// ~10k-row set extractCity is normally called with.

func TestExtractCity_RealTransactionShapes(t *testing.T) {
	localities := map[string]bool{"LODZ": true, "POZNAN": true, "WROCLAW": true}

	tests := []struct {
		name         string
		counterparty string
		description  string
		wantCity     string
		wantOK       bool
	}{
		{
			name:         "PayU-prefixed domain, clean city",
			counterparty: "PayU*rossmann.pl",
			description:  "DOP. MC 000000******0000 PŁATNOŚĆ KARTĄ 51.23 PLN  PayU*rossmann.pl Lodz TRANSAKCJA KARTĄ",
			wantCity:     "LODZ",
			wantOK:       true,
		},
		{
			name:         "bare domain, clean city",
			counterparty: "olx.pl",
			description:  "DOP. MC 000000******0000 PŁATNOŚĆ KARTĄ 4.94 PLN  olx.pl POZNAN TRANSAKCJA KARTĄ",
			wantCity:     "POZNAN",
			wantOK:       true,
		},
		{
			// Real corruption confirmed via the raw bytes: "Łódź" arrived as
			// "L" + 0x7F (a raw control byte where "ó" should be) + "łdz".
			// Only resolves via matchKnownLocality's fuzzy fallback.
			name:         "www-prefixed domain, corrupted city byte",
			counterparty: "www.helios.pl",
			description:  "DOP. MC 000000******0000 PŁATNOŚĆ KARTĄ 24.40 PLN  www.helios.pl L\x7fłdz TRANSAKCJA KARTĄ",
			wantCity:     "LODZ",
			wantOK:       true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			gotCity, gotOK := extractCity(tt.counterparty, tt.description, localities)
			if gotOK != tt.wantOK || gotCity != tt.wantCity {
				t.Errorf("extractCity(%q, ...) = (%q, %v), want (%q, %v)",
					tt.counterparty, gotCity, gotOK, tt.wantCity, tt.wantOK)
			}
		})
	}
}

func TestMatchKnownLocality(t *testing.T) {
	localities := map[string]bool{"LODZ": true, "WARSZAWA": true}

	tests := []struct {
		name      string
		candidate string
		wantCity  string
		wantOK    bool
	}{
		{"exact match", "LODZ", "LODZ", true},
		{"diacritic-only, uncorrupted", "ŁÓDŹ", "LODZ", true},
		{"real corrupted-byte case", "L\x7fŁDZ", "LODZ", true},
		{"unrelated string, no match", "XXXXXXXX", "", false},
		{"single substitution, within fuzzy distance 1", "LOMZ", "LODZ", true},
		{"far from any known locality, no false positive", "GDANSK", "", false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			gotCity, gotOK := matchKnownLocality(tt.candidate, localities)
			if gotOK != tt.wantOK || gotCity != tt.wantCity {
				t.Errorf("matchKnownLocality(%q, ...) = (%q, %v), want (%q, %v)",
					tt.candidate, gotCity, gotOK, tt.wantCity, tt.wantOK)
			}
		})
	}
}

func TestWithinEditDistanceOne(t *testing.T) {
	tests := []struct {
		a, b string
		want bool
	}{
		{"LODZ", "LODZ", true},
		{"LODZ", "LOMZ", true},  // one substitution
		{"LODZ", "LODZA", true}, // one insertion
		{"LODZA", "LODZ", true}, // one deletion
		{"LODZ", "WARSZAWA", false},
		{"LODZ", "LOMY", false}, // two substitutions
	}
	for _, tt := range tests {
		if got := withinEditDistanceOne(tt.a, tt.b); got != tt.want {
			t.Errorf("withinEditDistanceOne(%q, %q) = %v, want %v", tt.a, tt.b, got, tt.want)
		}
	}
}
