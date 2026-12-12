package fsq_test

// End-to-end coverage for the three real transactions that motivated this
// fix, run against the real fsq_places data (same convention as
// merchants/regression_test.go: connects to the dev Postgres server/main.go
// uses, skips cleanly if unreachable).

import (
	"database/sql"
	"fmt"
	"os"
	"testing"

	"github.com/devnyxie/relorum/fsq"
	"github.com/devnyxie/relorum/merchants"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/joho/godotenv"
)

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	_ = godotenv.Load("../.env")
	user := os.Getenv("POSTGRES_USER")
	pass := os.Getenv("POSTGRES_PASSWORD")
	port := os.Getenv("POSTGRES_PORT")
	name := os.Getenv("POSTGRES_DB")
	host := os.Getenv("POSTGRES_HOST")
	if user == "" || pass == "" || port == "" || name == "" || host == "" {
		t.Skip("Postgres connection env vars not set (see server/.env) - skipping integration test")
	}
	dsn := fmt.Sprintf("postgres://%s:%s@%s:%s/%s?sslmode=disable", user, pass, host, port, name)
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatalf("sql.Open: %v", err)
	}
	if err := db.Ping(); err != nil {
		t.Skip("Postgres not reachable - skipping integration test")
	}
	return db
}

func TestCategorizeWithFallback_RealTransactionShapes(t *testing.T) {
	db := testDB(t)
	defer db.Close()

	svc := fsq.NewService(db, true)
	patterns := merchants.LoadMerchantPatterns()

	tests := []struct {
		name         string
		counterparty string
		description  string
		wantCategory string
	}{
		{
			// Not Uncategorized is the actual bug fixed here. The specific
			// bucket among Shopping/Health depends on which real Łódź
			// Rossmann branches FSQ has tagged Cosmetics Store vs Pharmacy
			// (3 branches tie in word_sim; 2 are Cosmetics Store -> Shopping,
			// 1 is Pharmacy -> Health, so Shopping wins the local majority
			// vote) - a property of the underlying Places data and the
			// app's existing category_map.go rules, not of this fix.
			name:         "PayU-gateway-prefixed domain resolves via FSQ",
			counterparty: "PayU*rossmann.pl",
			description:  "DOP. MC 400000******0000 PŁATNOŚĆ KARTĄ 51.23 PLN  PayU*rossmann.pl Lodz TRANSAKCJA KARTĄ",
			wantCategory: "Shopping",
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
