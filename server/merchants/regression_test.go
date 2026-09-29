package merchants_test

// Regression coverage for the merchant-catalog projection (see
// EligibleMerchantPatterns, payments.SyncMerchantCatalog). No test-database
// provisioning convention exists in this repo yet - these connect directly
// to the same dev Postgres server/main.go uses (see server/.env) and skip
// cleanly if it isn't reachable, same as server/items/items_test.go.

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

// TestEligibleMerchantPatternsExcludeCategoryWords guards the exact bug
// class CategoryWord was added to prevent (see seed.go's doc comment: nine
// unrelated pharmacy visits once merged into one fake recurring payment) -
// a dictionary-word pattern like "APTEKA" must never be projected into the
// merchants table, or the same bug reappears one layer up, at the
// merchant-grouping level in the item-linking picker.
func TestEligibleMerchantPatternsExcludeCategoryWords(t *testing.T) {
	for _, p := range merchants.EligibleMerchantPatterns() {
		if p.CategoryWord {
			t.Errorf("EligibleMerchantPatterns() included CategoryWord pattern %q - must never become a merchants row", p.Pattern)
		}
		if !p.CleanName.Valid {
			t.Errorf("EligibleMerchantPatterns() included pattern %q with no CleanName", p.Pattern)
		}
	}
}

// TestMerchantsCatalogMatchesSeed confirms the DB projection (written by
// payments.SyncMerchantCatalog at boot) exactly reflects
// EligibleMerchantPatterns() - no stray hand-edited row, nothing stale or
// missing. merchants is meant to be a pure mechanical projection of
// merchants/seed.go; this is what keeps that true in practice.
//
// Scoped to pattern IS NOT NULL: a merchants row can now also come from
// the FSQ fallback (GetOrCreateMerchantByFSQPlace, keyed by fsq_place_id
// instead of a seed pattern) - that's a different, dynamically-discovered
// provenance this test has no seed list to compare against, so it's
// intentionally out of scope here.
func TestMerchantsCatalogMatchesSeed(t *testing.T) {
	db := testDB(t)
	defer db.Close()

	rows, err := db.Query(`SELECT pattern, clean_name, default_category, is_generic FROM merchants WHERE pattern IS NOT NULL`)
	if err != nil {
		t.Fatalf("query merchants: %v", err)
	}
	defer rows.Close()

	type row struct {
		cleanName, category string
		generic              bool
	}
	dbRows := map[string]row{}
	for rows.Next() {
		var pattern string
		var r row
		if err := rows.Scan(&pattern, &r.cleanName, &r.category, &r.generic); err != nil {
			t.Fatalf("scan: %v", err)
		}
		dbRows[pattern] = r
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("rows: %v", err)
	}
	if len(dbRows) == 0 {
		t.Skip("merchants table is empty - server hasn't booted (SyncMerchantCatalog) against this DB yet")
	}

	eligible := merchants.EligibleMerchantPatterns()
	seenPattern := map[string]bool{}
	for _, p := range eligible {
		if seenPattern[p.Pattern] {
			continue
		}
		seenPattern[p.Pattern] = true
		dbRow, ok := dbRows[p.Pattern]
		if !ok {
			t.Errorf("merchants table missing row for pattern %q - run SyncMerchantCatalog (see server/main.go boot)", p.Pattern)
			continue
		}
		if dbRow.cleanName != p.CleanName.String || dbRow.category != p.Category || dbRow.generic != p.Generic {
			t.Errorf("merchants row for %q is stale: got (%q,%q,%v), want (%q,%q,%v)",
				p.Pattern, dbRow.cleanName, dbRow.category, dbRow.generic, p.CleanName.String, p.Category, p.Generic)
		}
	}
	if len(dbRows) != len(seenPattern) {
		t.Errorf("merchants table has %d rows, expected %d eligible patterns - a stale/orphaned row?", len(dbRows), len(seenPattern))
	}
}

// TestRecategorizationIsStable is the explicit regression check this
// change requires: compare every already-stored, non-manually-overridden
// transaction against what the current pipeline would produce, one by
// one, and confirm nothing gets worse. This change added
// EligibleMerchantPatterns() and merchant_id resolution but deliberately
// touched no Categorize/Fingerprint logic - this proves that held, rather
// than assuming it.
//
// Recategorizes through fsq.Service.CategorizeWithFallback, the same call
// RecategorizeAll/the bank importer make - not the bare merchants.Categorize
// pattern layer alone. A merchant resolved only by the Places fallback (no
// seed.go pattern at all, e.g. a one-off local spot) is correct production
// behavior, not a regression; comparing against the pattern layer in
// isolation used to flag those as false-positive mismatches.
//
// Gated behind an env var rather than run by default: it checks *stored
// data* against the *current* pipeline, which will legitimately go out of
// sync any time someone edits merchants/seed.go without following up with
// a RecategorizeAll pass (see server/expenses/recategorize.go) - a real,
// separate, pre-existing condition this test is built to surface, not a
// code regression. Baking that into a normal `go test ./...` run would
// make CI fail for reasons unrelated to code health every time the
// pattern list evolves ahead of a reconcile. Run explicitly with
// CHECK_RECATEGORIZATION=true before a deploy that touches merchants/seed.go
// or server/merchants/patterns.go.
func TestRecategorizationIsStable(t *testing.T) {
	if os.Getenv("CHECK_RECATEGORIZATION") != "true" {
		t.Skip("set CHECK_RECATEGORIZATION=true to run this check against stored data")
	}
	db := testDB(t)
	defer db.Close()

	rows, err := db.Query(
		`SELECT t.id, COALESCE(t.counterparty_name,''), COALESCE(t.description,''), t.credit_debit,
		        t.category, t.category_generic, t.fingerprint, COALESCE(t.clean_merchant_name,''), u.country
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 JOIN users u ON u.id = bc.user_id
		 WHERE t.category_manual = false`,
	)
	if err != nil {
		t.Fatalf("query bank_transactions: %v", err)
	}
	defer rows.Close()

	patterns := merchants.LoadMerchantPatterns()
	fsqSvc := fsq.NewService(db, true)
	checked := 0
	mismatches := 0
	for rows.Next() {
		var id, counterparty, desc, cd, storedCategory, storedFingerprint, storedCleanName, country string
		var storedGeneric bool
		if err := rows.Scan(&id, &counterparty, &desc, &cd, &storedCategory, &storedGeneric, &storedFingerprint, &storedCleanName, &country); err != nil {
			t.Fatalf("scan: %v", err)
		}
		checked++

		category, cleanName, generic, _ := fsqSvc.CategorizeWithFallback(patterns, counterparty, desc, cd, country)
		fp := merchants.Fingerprint(patterns, counterparty, desc, cd)
		gotCleanName := ""
		if cleanName != nil {
			gotCleanName = *cleanName
		}

		if category != storedCategory || generic != storedGeneric || fp != storedFingerprint || gotCleanName != storedCleanName {
			mismatches++
			if mismatches <= 10 {
				t.Errorf("transaction %s regressed: category %q->%q generic %v->%v fingerprint %q->%q cleanName %q->%q",
					id, storedCategory, category, storedGeneric, generic, storedFingerprint, fp, storedCleanName, gotCleanName)
			}
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("rows: %v", err)
	}
	t.Logf("checked %d transactions, %d mismatches", checked, mismatches)
	if checked == 0 {
		t.Skip("no bank_transactions rows to check against")
	}
	if mismatches > 0 {
		t.Fatalf("%d/%d transactions would recategorize differently - this change must not alter existing categorization", mismatches, checked)
	}
}
