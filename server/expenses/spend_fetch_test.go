package expenses

// fetchSpendLedger is the only piece of the spend-ledger module that
// touches the database - one fetch of a user's transactions plus their own
// account IBANs, scanned into spendTx values with isInternalTransfer
// resolved. Everything interesting (eligibility, aggregation, the median,
// which transactions are a real internal transfer) is pure Go, tested
// without a database in spend_test.go. This file only proves the fetch
// itself is wired correctly against the real schema. No test-database
// provisioning convention exists in this repo yet - this connects directly
// to the same dev Postgres server/main.go uses (see server/.env) and skips
// cleanly if it isn't reachable, same as server/items/items_test.go and
// server/merchants/regression_test.go.

import (
	"database/sql"
	"testing"
	"time"

	"github.com/devnyxie/relorum/internal/testdb"

	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/scope"
	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib"
)

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	db := testdb.Open(t)
	return db
}

// testUser creates a throwaway user row, cleaned up (cascading to any bank
// connections/accounts/transactions created against it) when the test ends.
func testUser(t *testing.T, db *sql.DB) uuid.UUID {
	t.Helper()
	userID := uuid.New()
	_, err := db.Exec(
		`INSERT INTO users (id, email, first_name, last_name, primary_currency) VALUES ($1,$2,'Expenses','Test','PLN')`,
		userID, "expenses-test-"+userID.String()+"@example.invalid",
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

// testBankAccount creates a throwaway connection+account pair for userID,
// cascading away with the user cleanup above (no separate teardown needed).
func testBankAccount(t *testing.T, db *sql.DB, userID uuid.UUID) uuid.UUID {
	t.Helper()
	return testBankAccountWithIBAN(t, db, userID, "")
}

// testBankAccountWithIBAN is testBankAccount with an explicit IBAN, for
// tests exercising isInternalTransfer, which matches on accounts.iban.
func testBankAccountWithIBAN(t *testing.T, db *sql.DB, userID uuid.UUID, iban string) uuid.UUID {
	t.Helper()
	connID := uuid.New()
	_, err := db.Exec(
		`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, created_at)
		 VALUES ($1,$2,'Test Bank','PL',$3,now())`,
		connID, userID, uuid.New().String(),
	)
	if err != nil {
		t.Fatalf("creating test bank connection: %v", err)
	}
	accountID := uuid.New()
	_, err = db.Exec(
		`INSERT INTO accounts (kind, color, id, connection_id, user_id, account_uid, iban, currency, created_at)
		 VALUES ('bank', 'blue', $1,$2,$3,$4,NULLIF($5,''),'PLN',now())`,
		accountID, connID, userID, uuid.New().String(), iban,
	)
	if err != nil {
		t.Fatalf("creating test bank account: %v", err)
	}
	return accountID
}

func seedTransaction(t *testing.T, db *sql.DB, accountID uuid.UUID, bookingDate time.Time, amount float64, creditDebit, category, debtorIBAN, creditorIBAN string) {
	t.Helper()
	_, err := db.Exec(
		`INSERT INTO transactions
		   (id, account_id, external_id, booking_date, amount, currency, credit_debit, category, debtor_iban, creditor_iban, created_at)
		 VALUES ($1,$2,$3,$4,$5,'PLN',$6,$7,NULLIF($8,''),NULLIF($9,''),now())`,
		uuid.New(), accountID, uuid.New().String(), bookingDate.Format("2006-01-02"), amount, creditDebit, category, debtorIBAN, creditorIBAN,
	)
	if err != nil {
		t.Fatalf("seeding transaction: %v", err)
	}
}

func TestFetchSpendLedger_ScansAndResolvesInternalTransfers(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	const ibanA = "PL00000000000000000000000010"
	const ibanB = "PL00000000000000000000000011"
	const otherPersonIBAN = "PL00000000000000000000000099"
	accountA := testBankAccountWithIBAN(t, db, userID, ibanA)
	_ = testBankAccountWithIBAN(t, db, userID, ibanB)

	from := time.Now().UTC().AddDate(0, -1, 0)
	to := time.Now().UTC().AddDate(0, 1, 0)
	txnDate := from.AddDate(0, 0, 1)

	seedTransaction(t, db, accountA, txnDate, 300, "DBIT", "Groceries", ibanA, "")          // real spend
	seedTransaction(t, db, accountA, txnDate, 1000, "DBIT", "Other", ibanA, ibanB)          // real internal transfer
	seedTransaction(t, db, accountA, txnDate, 200, "DBIT", "Other", ibanA, otherPersonIBAN) // real spend, not internal

	svc := &Service{DB: db}
	sc, err := scope.All(db, userID)
	if err != nil {
		t.Fatal(err)
	}
	ledger, err := svc.fetchSpendLedger(sc, fx.NewTable(nil), from, to)
	if err != nil {
		t.Fatalf("fetchSpendLedger: %v", err)
	}
	if len(ledger.transactions) != 3 {
		t.Fatalf("got %d transactions, want 3", len(ledger.transactions))
	}

	var internalCount, eligibleCount int
	for _, tx := range ledger.transactions {
		if tx.isInternalTransfer {
			internalCount++
		}
		if tx.isEligibleSpend() {
			eligibleCount++
		}
	}
	if internalCount != 1 {
		t.Errorf("internalCount = %d, want 1 (only the account-A-to-account-B transfer)", internalCount)
	}
	if eligibleCount != 2 {
		t.Errorf("eligibleCount = %d, want 2 (groceries + payment to another person)", eligibleCount)
	}
}

// The ledger reaches back for the money that went out before its window,
// and reads a cash balance that dropped as cash spent.
func TestFetchSpendLedger_SettlesAcrossTheWindowAndCash(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	bank := testBankAccount(t, db, userID)
	cash := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO accounts (kind, color, id, user_id, name, currency, created_at) VALUES ('manual', 'blue', $1, $2, 'Cash', 'PLN', now())`,
		cash, userID,
	); err != nil {
		t.Fatal(err)
	}
	from, to := day(2026, 10, 1), day(2026, 11, 1)
	seedTransaction(t, db, bank, day(2026, 9, 20), 1000, "DBIT", "Transfer", "", "")
	seedTransaction(t, db, bank, day(2026, 10, 2), 1000, "CRDT", "Transfer", "", "")
	seedTransaction(t, db, bank, day(2026, 10, 5), 300, "DBIT", "Cash", "", "")
	for d, amount := range map[int]float64{1: 0, 5: 300, 20: 100} {
		if _, err := db.Exec(`INSERT INTO account_balance_entries (account_id, recorded_on, amount) VALUES ($1,$2,$3)`, cash, day(2026, 10, d), amount); err != nil {
			t.Fatal(err)
		}
	}
	sc, err := scope.All(db, userID)
	if err != nil {
		t.Fatal(err)
	}
	ledger, err := (&Service{DB: db}).fetchSpendLedger(sc, fx.NewTable(nil), from, to)
	if err != nil {
		t.Fatal(err)
	}
	for _, tx := range ledger.transactions {
		if tx.bookingDate.Before(from) {
			t.Errorf("kept %v from before the window", tx.bookingDate)
		}
	}
	// 300 taken out, stated in cash, 200 of it spent.
	if got := ledger.eligibleSpend(from, to); got != 200 {
		t.Errorf("October spend %.2f, want 200", got)
	}
}
