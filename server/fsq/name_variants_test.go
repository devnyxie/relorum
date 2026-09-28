package fsq

import "testing"

func TestStripDomainSuffixVariant(t *testing.T) {
	tests := []struct {
		name   string
		input  string
		want   string
		wantOK bool
	}{
		{"trailing .pl", "rossmann.pl", "rossmann", true},
		{"www prefix and .pl suffix", "www.helios.pl", "helios", true},
		{"bare domain", "olx.pl", "olx", true},
		{"trailing .com", "somestore.com", "somestore", true},
		{"no domain shape", "RESTAURACJA", "", false},
		{"corporate suffix, not a TLD", "Rossmann Sp. z o.o.", "", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, ok := stripDomainSuffixVariant(tt.input)
			if ok != tt.wantOK || got != tt.want {
				t.Errorf("stripDomainSuffixVariant(%q) = (%q, %v), want (%q, %v)", tt.input, got, ok, tt.want, tt.wantOK)
			}
		})
	}
}

// TestGatewayPrefixThenDomainSuffixCompose pins the two-strip shape that
// motivated making bestPlaceMatch's variant loop index-based: neither
// variant alone cleans "PayU*rossmann.pl" down to "rossmann", but applying
// the gateway strip's own output back through stripDomainSuffixVariant
// does - exactly what the index-based loop in places_lookup.go now does
// automatically.
func TestGatewayPrefixThenDomainSuffixCompose(t *testing.T) {
	afterGateway, ok := stripGatewayPrefixVariant("PayU*rossmann.pl")
	if !ok || afterGateway != "rossmann.pl" {
		t.Fatalf("stripGatewayPrefixVariant(\"PayU*rossmann.pl\") = (%q, %v), want (\"rossmann.pl\", true)", afterGateway, ok)
	}
	final, ok := stripDomainSuffixVariant(afterGateway)
	if !ok || final != "rossmann" {
		t.Fatalf("stripDomainSuffixVariant(%q) = (%q, %v), want (\"rossmann\", true)", afterGateway, final, ok)
	}
}
