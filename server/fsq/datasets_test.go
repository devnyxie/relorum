package fsq_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/devnyxie/relorum/fsq"
	"github.com/devnyxie/relorum/internal/testdb"
	"github.com/devnyxie/relorum/merchants"
	"github.com/parquet-go/parquet-go"
)

type testPlace struct {
	FsqPlaceID    string  `parquet:"fsq_place_id"`
	Name          string  `parquet:"name"`
	Country       string  `parquet:"country"`
	Locality      *string `parquet:"locality,optional"`
	CategoryLabel *string `parquet:"category_label,optional"`
}

func writePlaces(t *testing.T, places []testPlace) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "places.parquet")
	if err := parquet.WriteFile(path, places); err != nil {
		t.Fatal(err)
	}
	return path
}

func str(s string) *string { return &s }

// ZZ is not a real country, so this never touches real place data.
func TestImportReplacesAndRemovesACountry(t *testing.T) {
	db := testdb.Open(t)
	defer db.Close()
	svc := fsq.NewService(db)
	ctx := context.Background()
	t.Cleanup(func() { svc.Remove("ZZ") })

	count := func() int64 {
		for _, d := range must(svc.Datasets()) {
			if d.Country == "ZZ" {
				return d.Places
			}
		}
		return -1
	}

	first := writePlaces(t, []testPlace{
		{"zz1", "Kawiarnia Testowa", "ZZ", str("Testowo"), str("Dining and Drinking > Café")},
		{"zz2", "Apteka Testowa", "ZZ", str("Testowo"), str("Health and Medicine > Pharmacy")},
		{"zz3", "Bez Miasta", "ZZ", nil, nil},
	})
	if n, err := svc.Import(ctx, "ZZ", first); err != nil || n != 3 {
		t.Fatalf("import: %d, %v", n, err)
	}
	if got := count(); got != 3 {
		t.Fatalf("after import: %d places", got)
	}

	second := writePlaces(t, []testPlace{{"zz9", "Nowa", "ZZ", nil, nil}})
	if _, err := svc.Import(ctx, "ZZ", second); err != nil {
		t.Fatal(err)
	}
	if got := count(); got != 1 {
		t.Fatalf("re-import should replace, have %d places", got)
	}

	wrong := writePlaces(t, []testPlace{{"xx1", "Elsewhere", "XX", nil, nil}})
	if _, err := svc.Import(ctx, "ZZ", wrong); err == nil || !strings.Contains(err.Error(), "XX") {
		t.Fatalf("a file for another country should fail, got %v", err)
	}
	if got := count(); got != 1 {
		t.Fatalf("a failed import must keep the old data, have %d places", got)
	}
	var indexes int
	db.QueryRow(`SELECT count(*) FROM pg_indexes WHERE tablename = 'fsq_places' AND indexname IN ('fsq_places_name_trgm_idx', 'fsq_places_locality_lower_idx')`).Scan(&indexes)
	if indexes != 2 {
		t.Fatalf("lookup indexes missing after imports: %d", indexes)
	}

	if removed, err := svc.Remove("ZZ"); err != nil || !removed {
		t.Fatalf("remove: %v %v", removed, err)
	}
	var left int
	db.QueryRow(`SELECT count(*) FROM fsq_places WHERE country = 'ZZ'`).Scan(&left)
	if left != 0 || count() != -1 {
		t.Fatalf("remove left %d places", left)
	}
}

func TestFallbackOnlyForImportedCountries(t *testing.T) {
	db := testdb.Open(t)
	defer db.Close()
	svc := fsq.NewService(db)
	patterns := merchants.LoadMerchantPatterns()
	// No ZZ data: the fallback stays out and the seed's answer stands.
	cat, _, _, placeID := svc.CategorizeWithFallback(patterns, "Kawiarnia Testowa", "Kawiarnia Testowa Testowo", "DBIT", "ZZ")
	if placeID != nil || cat != merchants.Uncategorized {
		t.Fatalf("got %q %v without place data", cat, placeID)
	}
}

func TestDownload(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/places-pl.parquet" {
			w.Write([]byte("data"))
			return
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()
	orig := fsq.DatasetURL
	fsq.DatasetURL = func(c string) string { return srv.URL + "/places-" + strings.ToLower(c) + ".parquet" }
	defer func() { fsq.DatasetURL = orig }()

	path, err := fsq.Download(context.Background(), "PL")
	if err != nil {
		t.Fatal(err)
	}
	defer os.Remove(path)
	if b, _ := os.ReadFile(path); string(b) != "data" {
		t.Fatalf("downloaded %q", b)
	}
	if _, err := fsq.Download(context.Background(), "ZZ"); err != fsq.ErrNoDataset {
		t.Fatalf("missing country: %v", err)
	}
}

func TestNormalizeCountry(t *testing.T) {
	if c, err := fsq.NormalizeCountry(" pl "); c != "PL" || err != nil {
		t.Fatalf("%q %v", c, err)
	}
	for _, bad := range []string{"", "pol", "p1", "../x"} {
		if _, err := fsq.NormalizeCountry(bad); err == nil {
			t.Fatalf("%q accepted", bad)
		}
	}
}

func must[T any](v T, err error) T {
	if err != nil {
		panic(err)
	}
	return v
}
