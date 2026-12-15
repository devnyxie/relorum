package payments

import (
	"testing"

	"github.com/devnyxie/relorum/internal/testdb"
)

func TestSyncRetiresOldPatterns(t *testing.T) {
	db := testdb.Open(t)
	defer db.Close()
	s := NewService(db)
	if err := s.SyncMerchantCatalog(); err != nil {
		t.Fatal(err)
	}
	// "UBER  *TRIP" is a respelling of the current "UBER TRIP"; the other
	// pattern is gone from the seed entirely.
	for _, p := range []string{"UBER  *TRIP", "ZZ RETIRED PATTERN"} {
		if _, err := db.Exec(`INSERT INTO merchants (pattern, clean_name, default_category) VALUES ($1, 'Old', 'Other')`, p); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.SyncMerchantCatalog(); err != nil {
		t.Fatal(err)
	}
	var left int
	db.QueryRow(`SELECT count(*) FROM merchants WHERE pattern IN ('UBER  *TRIP', 'ZZ RETIRED PATTERN')`).Scan(&left)
	if left != 0 {
		t.Fatalf("%d retired rows left", left)
	}
	var current int
	db.QueryRow(`SELECT count(*) FROM merchants WHERE pattern = 'UBER TRIP'`).Scan(&current)
	if current != 1 {
		t.Fatalf("current pattern rows: %d", current)
	}
}
