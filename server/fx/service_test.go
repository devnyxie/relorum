package fx

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/joho/godotenv"
	"github.com/shopspring/decimal"
)

// testDB is the dev database with rates already synced (the API keeps
// them current); tests here read them and never write fake rates.
func testDB(t *testing.T) *sql.DB {
	t.Helper()
	_ = godotenv.Load("../.env")
	user, pass, host, port, name := os.Getenv("POSTGRES_USER"), os.Getenv("POSTGRES_PASSWORD"), os.Getenv("POSTGRES_HOST"), os.Getenv("POSTGRES_PORT"), os.Getenv("POSTGRES_DB")
	if user == "" || pass == "" || host == "" || port == "" || name == "" {
		t.Skip("Postgres connection env vars not set (see server/.env)")
	}
	db, err := sql.Open("pgx", fmt.Sprintf("postgres://%s:%s@%s:%s/%s?sslmode=disable", user, pass, host, port, name))
	if err != nil {
		t.Fatal(err)
	}
	if err := db.Ping(); err != nil {
		t.Skipf("Postgres not reachable: %v", err)
	}
	t.Cleanup(func() { db.Close() })
	var days int
	if err := db.QueryRow(`SELECT count(DISTINCT day) FROM fx_daily`).Scan(&days); err != nil || days < 30 {
		t.Skip("fx_daily not synced yet")
	}
	return db
}

func TestRate_MatchesSQLAndHandlesTheEdges(t *testing.T) {
	db := testDB(t)
	s := &Service{DB: db, now: time.Now}
	ctx := context.Background()
	var last time.Time
	if err := db.QueryRow(`SELECT max(day) FROM fx_daily`).Scan(&last); err != nil {
		t.Fatal(err)
	}
	day := last.AddDate(0, 0, -30)

	got, err := s.Rate(ctx, "PLN", "EUR", day)
	if err != nil {
		t.Fatal(err)
	}
	var sqlRate decimal.Decimal
	if err := db.QueryRow(`SELECT fx_rate('PLN', 'EUR', $1)`, day).Scan(&sqlRate); err != nil {
		t.Fatal(err)
	}
	if got.Value.Sub(sqlRate).Abs().GreaterThan(decimal.New(1, -14)) || got.Estimated || got.ObservedOn.After(day) {
		t.Errorf("Rate = %+v, fx_rate = %s", got, sqlRate)
	}

	inverse, err := s.Rate(ctx, "EUR", "PLN", day)
	if err != nil {
		t.Fatal(err)
	}
	if product := got.Value.Mul(inverse.Value); product.Sub(decimal.NewFromInt(1)).Abs().GreaterThan(decimal.New(1, -9)) {
		t.Errorf("PLN→EUR × EUR→PLN = %s, want 1", product)
	}

	future, err := s.Rate(ctx, "USD", "PLN", last.AddDate(0, 1, 0))
	if err != nil || !future.Estimated {
		t.Errorf("a future day should use the latest rate, estimated: %+v, %v", future, err)
	}
	if _, err := s.Rate(ctx, "USD", "PLN", time.Date(1990, 1, 1, 0, 0, 0, 0, time.UTC)); !errors.Is(err, ErrNoRate) {
		t.Errorf("a day before coverage must be ErrNoRate, got %v", err)
	}
	if same, err := s.Rate(ctx, "XXX", "XXX", day); err != nil || !same.Value.Equal(decimal.NewFromInt(1)) {
		t.Errorf("same currency must be 1 without a lookup, got %+v, %v", same, err)
	}

	jpy, err := s.Convert(ctx, decimal.RequireFromString("100.00"), "EUR", "JPY", day)
	if err != nil {
		t.Fatal(err)
	}
	if jpy.Amount.Exponent() < 0 && !jpy.Amount.Equal(jpy.Amount.Round(0)) {
		t.Errorf("JPY has no minor units, got %s", jpy.Amount)
	}
}

// A second instance skips the run while another holds the lock.
func TestSync_SkipsWhileAnotherInstanceRuns(t *testing.T) {
	db := testDB(t)
	ctx := context.Background()
	holder, err := db.Conn(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer holder.Close()
	if _, err := holder.ExecContext(ctx, `SELECT pg_advisory_lock(hashtextextended('fx_sync', 0))`); err != nil {
		t.Fatal(err)
	}
	defer holder.ExecContext(ctx, `SELECT pg_advisory_unlock(hashtextextended('fx_sync', 0))`)

	s := &Service{DB: db, providers: []provider{failingProvider{t}}, now: time.Now}
	if err := s.Sync(ctx); err != nil {
		t.Errorf("Sync while locked = %v, want a quiet skip", err)
	}
}

type failingProvider struct{ t *testing.T }

func (failingProvider) sourceID() string { return "ecb" }

func (p failingProvider) fetch(context.Context, time.Time, time.Time) ([]observation, error) {
	p.t.Error("fetched while another instance holds the lock")
	return nil, nil
}

func TestRegisterCurrencies_AddsUnseenValidCodesOnly(t *testing.T) {
	db := testDB(t)
	ctx := context.Background()
	t.Cleanup(func() { db.Exec(`DELETE FROM currencies WHERE code = 'QZQ'`) })

	if err := RegisterCurrencies(ctx, db, "PLN", "QZQ", "QZQ", "", "pl", "TOOLONG"); err != nil {
		t.Fatal(err)
	}
	var name string
	var minor int
	if err := db.QueryRow(`SELECT name, minor_units FROM currencies WHERE code = 'QZQ'`).Scan(&name, &minor); err != nil {
		t.Fatalf("QZQ not registered: %v", err)
	}
	if name != "QZQ" || minor != 2 {
		t.Errorf("QZQ = (%q, %d), want its code as name and 2 minor units", name, minor)
	}
	var plnName string
	if err := db.QueryRow(`SELECT name FROM currencies WHERE code = 'PLN'`).Scan(&plnName); err != nil || plnName != "Polish zloty" {
		t.Errorf("an existing code must be left as is, PLN name = %q (%v)", plnName, err)
	}
}

// A primary currency must always convert: every selectable code has a rate
// on the latest day.
func TestSelectableCurrenciesAreCovered(t *testing.T) {
	db := testDB(t)
	rows, err := db.Query(
		`SELECT c.code FROM currencies c
		 WHERE c.selectable AND NOT EXISTS (
		   SELECT 1 FROM fx_daily d WHERE d.currency = c.code AND d.day = (SELECT max(day) FROM fx_daily))`,
	)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var code string
		rows.Scan(&code)
		t.Errorf("primary currency %s has no rate on the latest day", code)
	}
}
