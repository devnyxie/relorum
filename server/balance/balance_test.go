package balance

// Integration tests against the same dev Postgres server/main.go uses (see
// server/.env); skipped cleanly when it isn't reachable, like the other
// packages' integration tests.

import (
	"database/sql"
	"fmt"
	"math"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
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
		t.Skipf("Postgres not reachable at %s:%s - skipping integration test (%v)", host, port, err)
	}
	t.Cleanup(func() { db.Close() })
	return db
}

func testUser(t *testing.T, db *sql.DB) uuid.UUID {
	t.Helper()
	userID := uuid.New()
	_, err := db.Exec(
		`INSERT INTO users (id, username, email, first_name, last_name, currency) VALUES ($1,$2,$3,'Balance','Test','PLN')`,
		userID, "balance-test-"+userID.String(), "balance-test-"+userID.String()+"@example.invalid",
	)
	if err != nil {
		t.Fatalf("creating test user: %v", err)
	}
	t.Cleanup(func() {
		if _, err := db.Exec(`DELETE FROM users WHERE id=$1`, userID); err != nil {
			t.Errorf("cleaning up test user: %v", err)
		}
	})
	return userID
}

func testAccount(t *testing.T, db *sql.DB, userID uuid.UUID) uuid.UUID {
	t.Helper()
	connID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, created_at)
		 VALUES ($1,$2,'Test Bank','PL',$3,now())`,
		connID, userID, uuid.New().String(),
	); err != nil {
		t.Fatalf("creating bank connection: %v", err)
	}
	accountID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO bank_accounts (id, connection_id, user_id, account_uid, currency, created_at)
		 VALUES ($1,$2,$3,$4,'PLN',now())`,
		accountID, connID, userID, uuid.New().String(),
	); err != nil {
		t.Fatalf("creating bank account: %v", err)
	}
	return accountID
}

func day(s string) time.Time {
	d, err := time.Parse("2006-01-02", s)
	if err != nil {
		panic(err)
	}
	return d
}

// seed inserts one transaction. signed is + for a credit, - for a debit;
// after < 0 means "no balance reported"; status "" leaves it NULL.
func seed(t *testing.T, db *sql.DB, accountID uuid.UUID, date string, signed, after float64, status string) {
	t.Helper()
	creditDebit, amount := "CRDT", signed
	if signed < 0 {
		creditDebit, amount = "DBIT", -signed
	}
	var balance any
	if after >= 0 {
		balance = after
	}
	if _, err := db.Exec(
		`INSERT INTO bank_transactions
		   (id, account_id, external_id, booking_date, amount, currency, credit_debit,
		    status, balance_after_amount, created_at)
		 VALUES ($1,$2,$3,$4,$5,'PLN',$6,NULLIF($7,''),$8,now())`,
		uuid.New(), accountID, uuid.New().String(), date, amount, creditDebit, status, balance,
	); err != nil {
		t.Fatalf("seeding transaction: %v", err)
	}
}

func seedReported(t *testing.T, db *sql.DB, accountID uuid.UUID, balanceType string, amount float64) {
	t.Helper()
	if _, err := db.Exec(
		`INSERT INTO bank_account_balances (account_id, balance_type, amount, currency, last_synced_at, created_at)
		 VALUES ($1,$2,$3,'PLN',now(),now())`,
		accountID, balanceType, amount,
	); err != nil {
		t.Fatalf("seeding reported balance: %v", err)
	}
}

func near(a, b float64) bool { return math.Abs(a-b) < 0.005 }

func requireNear(t *testing.T, what string, got, want float64) {
	t.Helper()
	if !near(got, want) {
		t.Fatalf("%s = %.2f, want %.2f", what, got, want)
	}
}

func TestIsBooked(t *testing.T) {
	str := func(s string) *string { return &s }
	cases := []struct {
		name   string
		status *string
		want   bool
	}{
		{"BOOK", str("BOOK"), true},
		{"absent", nil, true},
		{"empty", str(""), true},
		{"PDNG", str("PDNG"), false},
		{"INFO", str("INFO"), false},
		{"unrecognised code", str("FUTR"), false},
	}
	for _, c := range cases {
		if got := IsBooked(c.status); got != c.want {
			t.Errorf("%s: IsBooked = %v, want %v", c.name, got, c.want)
		}
	}
}

// The reported bug: the day closes with Allegro (-88,78) after the salary,
// at 11 017,31 - not at the salary row's 11 106,09.
func TestCurrent_SameDayOrder(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	acc := testAccount(t, db, userID)

	seed(t, db, acc, "2026-08-31", -53.10, 10889.13, "BOOK")
	// Inserted Allegro-first: insertion order must not decide the answer.
	seed(t, db, acc, "2026-09-28", -88.78, 11017.31, "BOOK")
	seed(t, db, acc, "2026-09-28", 8875.87, 11106.09, "BOOK")
	if err := Resequence(db, acc, []time.Time{day("2026-08-31"), day("2026-09-28")}); err != nil {
		t.Fatal(err)
	}

	current, err := Current(db, userID)
	if err != nil {
		t.Fatal(err)
	}
	requireNear(t, "Current", current, 11017.31)
}

func TestCurrent_IgnoresPendingRow(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	acc := testAccount(t, db, userID)

	seed(t, db, acc, "2026-09-01", -10, 500, "BOOK")
	seed(t, db, acc, "2026-09-02", -400, 100, "PDNG")

	current, err := Current(db, userID)
	if err != nil {
		t.Fatal(err)
	}
	requireNear(t, "Current", current, 500)
}

func TestCurrent_FallsBackToReportedBalanceWithoutTransactions(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	acc := testAccount(t, db, userID)
	seedReported(t, db, acc, "ITBD", 700)
	seedReported(t, db, acc, "CLBD", 650)

	current, err := Current(db, userID)
	if err != nil {
		t.Fatal(err)
	}
	requireNear(t, "Current (CLBD wins over ITBD)", current, 650)
}

func TestCurrent_PrefersTransactionsOverReported(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	acc := testAccount(t, db, userID)
	seed(t, db, acc, "2026-09-01", -10, 500, "BOOK")
	seedReported(t, db, acc, "ITBD", 9999)

	current, err := Current(db, userID)
	if err != nil {
		t.Fatal(err)
	}
	requireNear(t, "Current", current, 500)
}

func TestCurrent_SumsAccounts(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	a := testAccount(t, db, userID)
	b := testAccount(t, db, userID)
	seed(t, db, a, "2026-09-01", -10, 500, "BOOK")
	seed(t, db, b, "2026-09-02", -10, 250, "BOOK")

	current, err := Current(db, userID)
	if err != nil {
		t.Fatal(err)
	}
	requireNear(t, "Current", current, 750)
}

func TestHistory_SumsAcrossAccountsInsteadOfInterleaving(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	a := testAccount(t, db, userID)
	b := testAccount(t, db, userID)
	seed(t, db, a, "2026-09-01", -1, 100, "BOOK")
	seed(t, db, b, "2026-09-02", -1, 50, "BOOK")
	seed(t, db, a, "2026-09-03", -1, 120, "BOOK")

	history, err := History(db, userID)
	if err != nil {
		t.Fatal(err)
	}
	want := []float64{100, 150, 170}
	if len(history) != len(want) {
		t.Fatalf("got %d points, want %d: %+v", len(history), len(want), history)
	}
	for i, w := range want {
		requireNear(t, fmt.Sprintf("point %d", i), history[i].Balance, w)
	}
}

func TestHistory_OnePointPerDayAtTheTrueClose(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	acc := testAccount(t, db, userID)
	seed(t, db, acc, "2026-09-28", -88.78, 11017.31, "BOOK")
	seed(t, db, acc, "2026-09-28", 8875.87, 11106.09, "BOOK")
	if err := Resequence(db, acc, []time.Time{day("2026-09-28")}); err != nil {
		t.Fatal(err)
	}

	history, err := History(db, userID)
	if err != nil {
		t.Fatal(err)
	}
	if len(history) != 1 {
		t.Fatalf("got %d points, want 1: %+v", len(history), history)
	}
	requireNear(t, "day close", history[0].Balance, 11017.31)
}

func TestHistory_ExcludesPendingAndUndatedRows(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	acc := testAccount(t, db, userID)
	seed(t, db, acc, "2026-09-01", -10, 500, "BOOK")
	seed(t, db, acc, "2026-09-02", -400, 100, "PDNG")

	history, err := History(db, userID)
	if err != nil {
		t.Fatal(err)
	}
	if len(history) != 1 {
		t.Fatalf("got %d points, want 1: %+v", len(history), history)
	}
}

func TestMergeAccountHistories_CarriesForwardAndOmitsBeforeFirstPoint(t *testing.T) {
	a, b := uuid.New(), uuid.New()
	d1, d2, d3 := day("2026-09-01"), day("2026-09-02"), day("2026-09-03")
	got := mergeAccountHistories([]accountDay{
		{a, d1, 100}, {b, d2, 50}, {a, d3, 120},
	})
	want := []Point{{d1, 100}, {d2, 150}, {d3, 170}}
	if len(got) != len(want) {
		t.Fatalf("got %+v, want %+v", got, want)
	}
	for i := range want {
		if !got[i].Date.Equal(want[i].Date) || !near(got[i].Balance, want[i].Balance) {
			t.Fatalf("point %d: got %+v, want %+v", i, got[i], want[i])
		}
	}
}

func TestPending(t *testing.T) {
	db := testDB(t)
	cases := []struct {
		name     string
		balances map[string]float64
		want     float64
	}{
		{"hold on the account", map[string]float64{"ITBD": 11017.31, "ITAV": 10508.91}, 508.40},
		{"available above booked", map[string]float64{"ITBD": 100, "ITAV": 150}, 0},
		{"only one side reported", map[string]float64{"ITBD": 100}, 0},
		{"closing pair when no interim pair", map[string]float64{"CLBD": 300, "CLAV": 250}, 50},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			userID := testUser(t, db)
			acc := testAccount(t, db, userID)
			for kind, amount := range c.balances {
				seedReported(t, db, acc, kind, amount)
			}
			got, err := Pending(db, userID)
			if err != nil {
				t.Fatal(err)
			}
			requireNear(t, "Pending", got, c.want)
		})
	}
}

func TestResequenceUnsequenced_HealsRowsWithoutDaySeq(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	acc := testAccount(t, db, userID)
	seed(t, db, acc, "2026-09-28", -88.78, 11017.31, "BOOK")
	seed(t, db, acc, "2026-09-28", 8875.87, 11106.09, "BOOK")

	if err := ResequenceUnsequenced(db); err != nil {
		t.Fatal(err)
	}

	var unsequenced int
	if err := db.QueryRow(`SELECT count(*) FROM bank_transactions WHERE account_id=$1 AND day_seq IS NULL`, acc).Scan(&unsequenced); err != nil {
		t.Fatal(err)
	}
	if unsequenced != 0 {
		t.Fatalf("%d rows still have no day_seq", unsequenced)
	}
	current, err := Current(db, userID)
	if err != nil {
		t.Fatal(err)
	}
	requireNear(t, "Current after backfill", current, 11017.31)
}
