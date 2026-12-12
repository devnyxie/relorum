package payments_test

// No test-database provisioning convention exists in this repo yet - these
// connect directly to the same dev Postgres server/main.go uses (see
// server/.env) and skip cleanly if it isn't reachable, same as
// server/items/items_test.go and server/merchants/regression_test.go.

import (
	"database/sql"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/devnyxie/relorum/payments"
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

// testBankAccount creates a throwaway user + bank_connections +
// accounts row, cleaned up (cascading to any transactions/series
// created against it) when the test ends.
func testBankAccount(t *testing.T, db *sql.DB) (userID, accountID uuid.UUID) {
	t.Helper()
	userID = uuid.New()
	if _, err := db.Exec(
		`INSERT INTO users (id, username, email, first_name, last_name, primary_currency) VALUES ($1,$2,$3,'Series','Test','PLN')`,
		userID, "series-test-"+userID.String(), "series-test-"+userID.String()+"@example.invalid",
	); err != nil {
		t.Fatalf("creating test user: %v", err)
	}
	t.Cleanup(func() {
		if _, err := db.Exec(`DELETE FROM users WHERE id=$1`, userID); err != nil {
			t.Errorf("cleaning up test user: %v", err)
		}
	})

	connID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, created_at) VALUES ($1,$2,'Test Bank','PL','sess',now())`,
		connID, userID,
	); err != nil {
		t.Fatalf("creating test bank connection: %v", err)
	}

	accountID = uuid.New()
	if _, err := db.Exec(
		`INSERT INTO accounts (kind, color, id, connection_id, user_id, account_uid, currency, created_at) VALUES ('bank', 'blue', $1,$2,$3,$4,'PLN',now())`,
		accountID, connID, userID, "acct-"+accountID.String(),
	); err != nil {
		t.Fatalf("creating test bank account: %v", err)
	}
	return userID, accountID
}

// insertBankTransaction inserts one bank_transactions row under an
// already-created account (see testBankAccount) and returns its id.
func insertBankTransaction(t *testing.T, db *sql.DB, accountID uuid.UUID, amount float64) uuid.UUID {
	t.Helper()
	txID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO bank_transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, created_at)
		 VALUES ($1,$2,$3,$4,$5,'PLN','DBIT','Test Payee',now())`,
		txID, accountID, "ext-"+txID.String(), time.Now().UTC().Format("2006-01-02"), amount,
	); err != nil {
		t.Fatalf("creating test bank transaction: %v", err)
	}
	return txID
}

// TestAttachTransactionToSeries_IdempotentOnRepeatedCall is a regression
// test for the occurrence_count drift found live in the dev DB (e.g. a
// series showing occurrence_count=4 for only 2 real bank_transactions
// rows) - traced to AttachTransactionToSeries having no protection against
// being called more than once for the same transaction, contrary to the
// "never re-run" guarantee its own doc comment claimed but didn't enforce.
// Calls it twice for the identical txID and asserts the series' state
// (occurrence_count) only reflects one real attach.
func TestAttachTransactionToSeries_IdempotentOnRepeatedCall(t *testing.T) {
	db := testDB(t)
	userID, accountID := testBankAccount(t, db)
	txID := insertBankTransaction(t, db, accountID, 10.00)
	svc := &payments.Service{DB: db}

	bookingDate := time.Now().UTC()
	attach := func() error {
		return svc.AttachTransactionToSeries(txID, userID, "TEST PAYEE", "PLN", "DBIT", 10.00, bookingDate, nil, uuid.NullUUID{})
	}

	if err := attach(); err != nil {
		t.Fatalf("first AttachTransactionToSeries: %v", err)
	}
	if err := attach(); err != nil {
		t.Fatalf("second AttachTransactionToSeries: %v", err)
	}

	var seriesCount int
	if err := db.QueryRow(
		`SELECT count(*) FROM payment_series WHERE user_id=$1 AND fingerprint='TEST PAYEE'`, userID,
	).Scan(&seriesCount); err != nil {
		t.Fatalf("counting series: %v", err)
	}
	if seriesCount != 1 {
		t.Fatalf("expected exactly 1 payment_series row, got %d", seriesCount)
	}

	var occurrenceCount int
	if err := db.QueryRow(
		`SELECT occurrence_count FROM payment_series WHERE user_id=$1 AND fingerprint='TEST PAYEE'`, userID,
	).Scan(&occurrenceCount); err != nil {
		t.Fatalf("reading occurrence_count: %v", err)
	}
	if occurrenceCount != 1 {
		t.Fatalf("expected occurrence_count=1 after two calls for the same txID, got %d", occurrenceCount)
	}
}

// TestAttachTransactionToSeries_TwoRealTransactionsCountCorrectly is the
// non-degenerate companion to the idempotency test above: two distinct
// real transactions for the same payee must still both count, so the
// idempotency guard isn't accidentally suppressing legitimate increments.
func TestAttachTransactionToSeries_TwoRealTransactionsCountCorrectly(t *testing.T) {
	db := testDB(t)
	userID, accountID := testBankAccount(t, db)
	tx1 := insertBankTransaction(t, db, accountID, 10.00)
	tx2 := insertBankTransaction(t, db, accountID, 10.00)

	svc := &payments.Service{DB: db}
	bookingDate := time.Now().UTC()
	if err := svc.AttachTransactionToSeries(tx1, userID, "TEST PAYEE 2", "PLN", "DBIT", 10.00, bookingDate, nil, uuid.NullUUID{}); err != nil {
		t.Fatalf("attaching tx1: %v", err)
	}
	if err := svc.AttachTransactionToSeries(tx2, userID, "TEST PAYEE 2", "PLN", "DBIT", 10.00, bookingDate, nil, uuid.NullUUID{}); err != nil {
		t.Fatalf("attaching tx2: %v", err)
	}

	var occurrenceCount int
	if err := db.QueryRow(
		`SELECT occurrence_count FROM payment_series WHERE user_id=$1 AND fingerprint='TEST PAYEE 2'`, userID,
	).Scan(&occurrenceCount); err != nil {
		t.Fatalf("reading occurrence_count: %v", err)
	}
	if occurrenceCount != 2 {
		t.Fatalf("expected occurrence_count=2 for two distinct real transactions, got %d", occurrenceCount)
	}
}
