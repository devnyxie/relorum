package fsq_test

// End-to-end coverage for the three real transactions that motivated this
// fix, run against the real fsq_places data (same convention as
// merchants/regression_test.go: connects to the dev Postgres server/main.go
// uses, skips cleanly if unreachable).

import (
	"database/sql"
	"github.com/devnyxie/relorum/internal/testdb"
	"testing"

	"github.com/devnyxie/relorum/fsq"
	"github.com/devnyxie/relorum/merchants"
	_ "github.com/jackc/pgx/v5/stdlib"
)

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	db := testdb.Open(t)
	var loaded bool
	if err := db.QueryRow(`SELECT EXISTS (SELECT 1 FROM place_datasets WHERE country = 'PL')`).Scan(&loaded); err != nil || !loaded {
		t.Skip("fsq_places not loaded - skipping (relorum import-places pl)")
	}
	return db
}

func TestCategorizeWithFallback_RealTransactionShapes(t *testing.T) {
	db := testDB(t)
	defer db.Close()

	svc := fsq.NewService(db)
	patterns := merchants.LoadMerchantPatterns()

	tests := []struct {
		name         string
		counterparty string
		description  string
		wantCategory string
	}{
		{
			// Most Łódź places named exactly "Rossmann" are Drugstore, which
			// category_map.go files under Health.
			name:         "PayU-gateway-prefixed domain resolves via FSQ",
			counterparty: "PayU*rossmann.pl",
			description:  "DOP. MC 400000******0000 PŁATNOŚĆ KARTĄ 51.23 PLN  PayU*rossmann.pl Lodz TRANSAKCJA KARTĄ",
			wantCategory: "Health",
		},
		{
			name:         "www-prefixed domain with corrupted city resolves via FSQ",
			counterparty: "www.helios.pl",
			description:  "DOP. MC 400000******0000 PŁATNOŚĆ KARTĄ 24.40 PLN  www.helios.pl L\x7fłdz TRANSAKCJA KARTĄ",
			wantCategory: "Entertainment",
		},
		{
			name:         "OLX resolves via seed pattern, no physical FSQ presence",
			counterparty: "olx.pl",
			description:  "DOP. MC 400000******0000 PŁATNOŚĆ KARTĄ 4.94 PLN  olx.pl POZNAN TRANSAKCJA KARTĄ",
			wantCategory: "Shopping",
		},
		{
			name:         "diacritics and a leading kind word: Klub Wedrowki is the pub Wędrówki",
			counterparty: "Klub Wedrowki",
			description:  "DOP. MC 400000******0000 PŁATNOŚĆ KARTĄ 16.00 PLN  Klub Wedrowki Wroclaw TRANSAKCJA KARTĄ",
			wantCategory: "Dining",
		},
		{
			name:         "owning company prefix and store code: LPP CROPP is Cropp",
			counterparty: "LPP CROPP 1511716",
			description:  "DOP. MC 400000******0000 PŁATNOŚĆ KARTĄ 107.99 PLN  LPP CROPP 1511716 WROCLAW TRANSAKCJA KARTĄ",
			wantCategory: "Shopping",
		},
		{
			name:         "BLIK purchase with a street but no city looks country-wide",
			counterparty: "Super-Pharm Domaniewska 48",
			description:  "Zakup BLIK Super-Pharm Domaniewska 48 ref:00000000000 OBCIĄŻENIE",
			wantCategory: "Health",
		},
		{
			name:         "BLIK without a city never settles on a one-off business elsewhere",
			counterparty: "SOFORA ANNA NAWARA Wojska",
			description:  "Zakup BLIK SOFORA ANNA NAWARA Wojska Polskiego 2 ref:00000000000 OBCIĄŻENIE",
			wantCategory: "Uncategorized",
		},
		{
			name:         "a word many unrelated companies share is no chain",
			counterparty: "Global Gaming Service Strmec",
			description:  "Zakup BLIK Global Gaming Service Strmec Stubicki 124 ref:00000000000 OBCIĄŻENIE",
			wantCategory: "Entertainment",
		},
		{
			name:         "a hyphenated name is not split into an unrelated business",
			counterparty: "FOTO - PANEK",
			description:  "DOP. MC 400000******0000 PŁATNOŚĆ KARTĄ 60.00 PLN  FOTO - PANEK Wroclaw TRANSAKCJA KARTĄ",
			wantCategory: "Uncategorized",
		},
		{
			name:         "shop behind a payment gateway, city is the gateway's",
			counterparty: "Klarna*X-Kom",
			description:  "DOP. MC 400000******0000 PŁATNOŚĆ KARTĄ 689.00 PLN  Klarna*X-Kom Stockholm TRANSAKCJA KARTĄ",
			wantCategory: "Shopping",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			category, _, _, _ := svc.CategorizeWithFallback(patterns, tt.counterparty, tt.description, "DBIT", "PL")
			if category != tt.wantCategory {
				t.Errorf("CategorizeWithFallback(%q, ...) category = %q, want %q", tt.counterparty, category, tt.wantCategory)
			}
		})
	}
}
