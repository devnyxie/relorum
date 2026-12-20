package fsq

import "testing"

// Shapes from real banks (see card_text.go), with each test's localities
// standing in for its country's.
func TestReadCardPayee(t *testing.T) {
	localities := map[string]bool{
		"BRUXELLES": true, "VIRY": true, "TALLINN": true, "VALENCIA": true, "MILANO": true,
		"LONDON": true, "CITY": true, "METROPOLIS": true, "HALLE": true, "AMSTERDAM": true,
	}
	tests := []struct {
		name, counterparty, description string
		want                            cardPayee
		wantOK                          bool
	}{
		{
			name:         "Commerzbank: town and country code in the creditor",
			counterparty: "SHOP NAME CITY DE",
			description:  "Kartenzahlung",
			want:         cardPayee{name: "SHOP NAME", city: "CITY", whole: "SHOP NAME CITY", card: true},
			wantOK:       true,
		},
		{
			name:        "KBC: postal code and town before the card wording",
			description: "CARREFOUR ST GIL BE1060 BRUXELLES Betaling met Google Pay via Debit Mastercard 28-08-2024 om 19.15 uur 5127 04XX XXXX 1637 5853 98XX XXXX 2266 JOHN SMITH",
			want:        cardPayee{name: "CARREFOUR ST GIL", city: "BRUXELLES", whole: "CARREFOUR ST GIL BRUXELLES", card: true},
			wantOK:      true,
		},
		{
			name:        "CBC: country code between payee and town",
			description: "ONKART FR Viry Paiement Maestro par Carte de débit CBC 05-09-2024 à 15.43 heures 6703 19XX XXXX X201 5 JOHN DOE",
			want:        cardPayee{name: "ONKART", city: "VIRY", whole: "ONKART FR VIRY", card: true},
			wantOK:      true,
		},
		{
			name:        "ABN AMRO: comma-separated fields, town last",
			description: "BEA, Betaalpas, My Payee Name,PAS123, NR:123A4B, 09.12.23/15:43, AMSTERDAM",
			want:        cardPayee{name: "MY PAYEE NAME", city: "AMSTERDAM", whole: "MY PAYEE NAME", card: true},
			wantOK:      true,
		},
		{
			name:        "LHV: backslash-separated fields, no card wording",
			description: `(..1234) 2025-01-02 09:32 CrustumOU\Poordi 3\Tallinn\10156     ESTEST`,
			want:        cardPayee{name: "CRUSTUMOU", city: "TALLINN", whole: "CRUSTUMOU"},
			wantOK:      true,
		},
		{
			name:        "Spanish card purchase",
			description: "COMPRA CON TARJETA MERCADONA VALENCIA",
			want:        cardPayee{name: "MERCADONA", city: "VALENCIA", whole: "MERCADONA VALENCIA", card: true},
			wantOK:      true,
		},
		{
			name:        "Italian card abroad: three-letter country code",
			description: "PAGAMENTO SU CIRCUITO INTERNAZIONALE HEALTHCARE DISTRICT ZX042 METROPOLIS ITA Operazione carta ****8005 del 15.09.2025",
			want:        cardPayee{name: "HEALTHCARE DISTRICT", city: "METROPOLIS", whole: "HEALTHCARE DISTRICT METROPOLIS", card: true},
			wantOK:      true,
		},
		{
			name:        "UK: store number, town and country code",
			description: "POS 5250 27DEC24 TESCO STORE 3243 LONDON GB",
			want:        cardPayee{name: "TESCO STORE", city: "LONDON", whole: "TESCO STORE LONDON", card: true},
			wantOK:      true,
		},
		{
			name:        "Fortuneo: card and date, no town",
			description: "CARTE 03/07 SPORT MARKET",
			want:        cardPayee{name: "SPORT MARKET", whole: "SPORT MARKET", card: true},
			wantOK:      true,
		},
		{
			name:         "Virgin Money: card number before the payee",
			counterparty: "",
			description:  "Card 99, Tesco Express",
			want:         cardPayee{name: "TESCO EXPRESS", whole: "TESCO EXPRESS", card: true},
			wantOK:       true,
		},
		{
			name:         "creditor that is only the card scheme",
			counterparty: "VISA XXXXXXXXXXXXXXXXXXXX",
			description:  "Card Payment to Netto Marken-Discount",
			want:         cardPayee{name: "NETTO MARKEN-DISCOUNT", whole: "NETTO MARKEN-DISCOUNT", card: true},
			wantOK:       true,
		},
		{
			name:         "transfer to a person is never a shop",
			counterparty: "Peter Muster",
			description:  "Miete Januar",
			wantOK:       false,
		},
		{
			name:         "direct debit without a town is not read",
			counterparty: "VODAFONE GMBH",
			description:  "SEPA-LASTSCHRIFT VODAFONE GMBH EREF+12345 MREF+ABC",
			wantOK:       false,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, ok := readCardPayee(tt.counterparty, tt.description, localities)
			if ok != tt.wantOK || (ok && got != tt.want) {
				t.Errorf("readCardPayee() = %+v, %v; want %+v, %v", got, ok, tt.want, tt.wantOK)
			}
		})
	}
}

func TestStripCorporateSuffixAcrossCountries(t *testing.T) {
	for in, want := range map[string]string{
		"REWE Markt GmbH":             "REWE Markt",
		"Aldi GmbH & Co. KG":          "Aldi",
		"TESCO STORES LTD":            "TESCO STORES",
		"Esselunga S.p.A.":            "Esselunga",
		"Albert Heijn B.V.":           "Albert Heijn",
		"Mercadona S.A.":              "Mercadona",
		"Lidl Česká republika s.r.o.": "Lidl Česká republika",
		"IKEA Retail Sp. z o.o.":      "IKEA",
	} {
		if got, ok := stripCorporateSuffixVariant(in); !ok || got != want {
			t.Errorf("stripCorporateSuffixVariant(%q) = %q, %v; want %q", in, got, ok, want)
		}
	}
	for _, in := range []string{"Zara", "BURGER BAR", "Bastas"} {
		if got, ok := stripCorporateSuffixVariant(in); ok {
			t.Errorf("stripCorporateSuffixVariant(%q) = %q, want unchanged", in, got)
		}
	}
	if got := foldDiacritics("København Æblehaven Straße"); got != "Kobenhavn AEblehaven Strasse" {
		t.Errorf("foldDiacritics = %q", got)
	}
}

func TestWordDropsKeepHyphenatedNames(t *testing.T) {
	if got := progressiveLeadingWordDrops("FOTO - PANEK"); len(got) != 0 {
		t.Errorf("leading drops = %q, want none", got)
	}
	if got := progressiveTrailingWordDrops("FOTO - PANEK"); len(got) != 0 {
		t.Errorf("trailing drops = %q, want none", got)
	}
	if got := progressiveLeadingWordDrops("Klub Wedrowki"); len(got) != 1 || got[0] != "Wedrowki" {
		t.Errorf("leading drops = %q, want [Wedrowki]", got)
	}
}
