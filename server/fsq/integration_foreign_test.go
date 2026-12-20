package fsq_test

import (
	"testing"

	"github.com/devnyxie/relorum/fsq"
	"github.com/devnyxie/relorum/internal/testdb"
	"github.com/devnyxie/relorum/merchants"
)

// Payments in the shapes other countries' banks send (see card_text.go),
// against that country's real place data. Each case skips unless its
// country is imported (relorum import-places <cc>).
func TestCategorizeWithFallback_OtherCountries(t *testing.T) {
	db := testdb.Open(t)
	svc := fsq.NewService(db)
	patterns := merchants.LoadMerchantPatterns()

	tests := []struct {
		name, country, counterparty, description, creditDebit string
		wantCategory                                          string
	}{
		{
			name: "es: card purchase, shop and town in the text", country: "ES",
			description:  "COMPRA CON TARJETA MERCADONA VALENCIA",
			wantCategory: "Groceries",
		},
		{
			name: "es: creditor names the shop, text the town", country: "ES",
			counterparty: "MERCADONA", description: "COMPRA TARJETA 4B MERCADONA SEVILLA 12/03",
			wantCategory: "Groceries",
		},
		{
			name: "gb: store number, town and country code", country: "GB",
			description:  "POS 5250 27DEC24 TESCO STORE 3243 LONDON GB",
			wantCategory: "Groceries",
		},
		{
			name: "gb: card payment to a chain, no town", country: "GB",
			description:  "Card Payment to PRET A MANGER",
			wantCategory: "Dining",
		},
		{
			name: "be: postal code and town before the card wording", country: "BE",
			description:  "CARREFOUR ST GIL BE1060 BRUXELLES Betaling met Google Pay via Debit Mastercard 28-08-2024 om 19.15 uur 5127 04XX XXXX 1637 5853 98XX XXXX 2266 JOHN SMITH",
			wantCategory: "Groceries",
		},
		{
			name: "it: POS payment with town", country: "IT",
			description:  "PAGAMENTO POS ESSELUNGA MILANO",
			wantCategory: "Groceries",
		},
		{
			name: "gb: transfer to a person stays uncategorized", country: "GB",
			counterparty: "John Smith", description: "Rent December",
			wantCategory: merchants.Uncategorized,
		},
		{
			name: "es: transfer to a person stays uncategorized", country: "ES",
			counterparty: "JUAN PEREZ GARCIA", description: "TRANSFERENCIA EMITIDA ALQUILER",
			wantCategory: merchants.Uncategorized,
		},
	}

	loaded := map[string]bool{}
	datasets, err := svc.Datasets()
	if err != nil {
		t.Fatal(err)
	}
	for _, d := range datasets {
		loaded[d.Country] = true
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if !loaded[tt.country] {
				t.Skipf("no place data for %s", tt.country)
			}
			cd := tt.creditDebit
			if cd == "" {
				cd = "DBIT"
			}
			category, _, _, _ := svc.CategorizeWithFallback(patterns, tt.counterparty, tt.description, cd, tt.country)
			if category != tt.wantCategory {
				t.Errorf("CategorizeWithFallback(%q, %q) = %q, want %q", tt.counterparty, tt.description, category, tt.wantCategory)
			}
		})
	}
}
