package expenses

// Pure validation logic (parseSort/parseLimit/parseExpensesFilters) needs
// no DB, so these run as plain unit tests rather than following the
// connect-to-a-real-Postgres convention used elsewhere in this package's
// handlers - see server/user/oauth_test.go for that convention.

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/labstack/echo/v5"
)

func testContext(rawQuery string) *echo.Context {
	e := echo.New()
	req := httptest.NewRequest(http.MethodGet, "/bank/expenses?"+rawQuery, nil)
	rec := httptest.NewRecorder()
	return e.NewContext(req, rec)
}

func TestParseSort(t *testing.T) {
	cases := []struct {
		name      string
		query     string
		wantField sortField
		wantDir   sortDir
		wantErr   bool
	}{
		{"defaults", "", sortDate, dirDesc, false},
		{"explicit date asc", "sort=date&dir=asc", sortDate, dirAsc, false},
		{"amount defaults desc", "sort=amount", sortAmount, dirDesc, false},
		{"merchant defaults asc", "sort=merchant", sortMerchant, dirAsc, false},
		{"category defaults asc", "sort=category", sortCategory, dirAsc, false},
		{"unsupported field", "sort=balance", "", "", true},
		{"unsupported dir", "sort=date&dir=sideways", "", "", true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			field, dir, err := parseSort(testContext(tc.query))
			if tc.wantErr {
				if err == nil {
					t.Fatalf("expected error, got field=%v dir=%v", field, dir)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if field != tc.wantField || dir != tc.wantDir {
				t.Fatalf("got field=%v dir=%v, want field=%v dir=%v", field, dir, tc.wantField, tc.wantDir)
			}
		})
	}
}

func TestParseLimit(t *testing.T) {
	cases := []struct {
		name    string
		query   string
		want    int
		wantErr bool
	}{
		{"default", "", defaultExpensesPageSize, false},
		{"allowed 100", "limit=100", 100, false},
		{"allowed 200", "limit=200", 200, false},
		{"not allowlisted", "limit=13", 0, true},
		{"not a number", "limit=abc", 0, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := parseLimit(testContext(tc.query))
			if tc.wantErr {
				if err == nil {
					t.Fatalf("expected error, got %d", got)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if got != tc.want {
				t.Fatalf("got %d, want %d", got, tc.want)
			}
		})
	}
}

func TestParseExpensesFilters(t *testing.T) {
	t.Run("valid category", func(t *testing.T) {
		f, err := parseExpensesFilters(testContext("category=Groceries&category=Dining"))
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if len(f.Categories) != 2 {
			t.Fatalf("got %v", f.Categories)
		}
	})

	t.Run("uncategorized is a valid filter value despite not being editable", func(t *testing.T) {
		if _, err := parseExpensesFilters(testContext("category=Uncategorized")); err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
	})

	t.Run("unknown category rejected", func(t *testing.T) {
		if _, err := parseExpensesFilters(testContext("category=NotReal")); err == nil {
			t.Fatal("expected error")
		}
	})

	t.Run("date_from after date_to rejected", func(t *testing.T) {
		if _, err := parseExpensesFilters(testContext("date_from=2026-09-10&date_to=2026-01-01")); err == nil {
			t.Fatal("expected error")
		}
	})

	t.Run("malformed date rejected", func(t *testing.T) {
		if _, err := parseExpensesFilters(testContext("date_from=not-a-date")); err == nil {
			t.Fatal("expected error")
		}
	})

	t.Run("amount_min above amount_max rejected", func(t *testing.T) {
		if _, err := parseExpensesFilters(testContext("amount_min=300&amount_max=100")); err == nil {
			t.Fatal("expected error")
		}
	})

	t.Run("unsupported direction rejected", func(t *testing.T) {
		if _, err := parseExpensesFilters(testContext("direction=sideways")); err == nil {
			t.Fatal("expected error")
		}
	})

	t.Run("credit/debit map to CRDT/DBIT", func(t *testing.T) {
		f, err := parseExpensesFilters(testContext("direction=credit"))
		if err != nil || f.Direction != "CRDT" {
			t.Fatalf("got %q, err=%v", f.Direction, err)
		}
		f, err = parseExpensesFilters(testContext("direction=debit"))
		if err != nil || f.Direction != "DBIT" {
			t.Fatalf("got %q, err=%v", f.Direction, err)
		}
	})

	t.Run("search text too long rejected", func(t *testing.T) {
		long := make([]byte, maxExpensesSearchLength+1)
		for i := range long {
			long[i] = 'a'
		}
		if _, err := parseExpensesFilters(testContext("q=" + string(long))); err == nil {
			t.Fatal("expected error")
		}
	})
}

func TestCursorFieldDirMismatchIsRejectedByCallers(t *testing.T) {
	// GetExpensesPage itself needs a DB, so this only pins the
	// encode/decode round-trip that the mismatch check in
	// GetExpensesPage relies on - a cursor minted for one sort must
	// decode back with that exact Field/Dir so the handler's
	// `decoded.Field != sort || decoded.Dir != dir` guard can fire.
	raw := encodeCursor(expensesCursor{Field: sortAmount, Dir: dirDesc, HasValue: true, Value: strPtr("12.50")})
	decoded, err := decodeCursor(raw)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if decoded.Field != sortAmount || decoded.Dir != dirDesc {
		t.Fatalf("got field=%v dir=%v", decoded.Field, decoded.Dir)
	}
	if decoded.Field == sortDate {
		t.Fatal("sanity check: decoded field should not equal a different sort")
	}
}

func strPtr(s string) *string { return &s }
