package expenses

// Integration test for computeExpensesSummary - the whole business
// computation behind GET /bank/expenses/summary, exercised directly with
// just a userID and a reference time. No echo.Context, no HTTP fixture:
// before Candidate 2 of the architecture review, nobody had ever tested
// GetExpensesSummary as a whole, because the only way in was through the
// full HTTP handler. It still needs a real Postgres (currentBalance,
// balanceAtMonthStart and TotalGoalsReserve aren't pure functions, only
// the spend-ledger arithmetic inside is - see spend_test.go for that), so
// this connects to the same dev Postgres server/main.go uses (see
// server/.env) and skips cleanly if it isn't reachable.

import (
	"database/sql"
	"testing"
	"time"

	"github.com/devnyxie/relorum/fsq"
	"github.com/devnyxie/relorum/goals"
	"github.com/devnyxie/relorum/payments"
	"github.com/google/uuid"
)

func seedTransactionWithBalance(t *testing.T, db *sql.DB, accountID uuid.UUID, bookingDate time.Time, amount float64, creditDebit, category string, balanceAfter float64) {
	t.Helper()
	_, err := db.Exec(
		`INSERT INTO bank_transactions
		   (id, account_id, external_id, booking_date, amount, currency, credit_debit, category, balance_after_amount, balance_after_currency, created_at)
		 VALUES ($1,$2,$3,$4,$5,'PLN',$6,$7,$8,'PLN',now())`,
		uuid.New(), accountID, uuid.New().String(), bookingDate.Format("2006-01-02"), amount, creditDebit, category, balanceAfter,
	)
	if err != nil {
		t.Fatalf("seeding transaction with balance: %v", err)
	}
}

func TestComputeExpensesSummary_EndToEnd(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	accountID := testBankAccount(t, db, userID)
	svc := &Service{DB: db, Goals: &goals.Service{DB: db}, FSQ: fsq.NewService(db, false), Payments: payments.NewService(db)}

	// "Now" is fixed (not time.Now()) so this test is fully deterministic:
	// September 15, day 15 of a 30-day month.
	now := time.Date(2026, 9, 15, 0, 0, 0, 0, time.UTC)

	// Median window months: June=1000, July=1200, August=900+100=1000.
	seedTransactionWithBalance(t, db, accountID, time.Date(2026, 6, 10, 0, 0, 0, 0, time.UTC), 1000, "DBIT", "Groceries", 5000)
	seedTransactionWithBalance(t, db, accountID, time.Date(2026, 7, 10, 0, 0, 0, 0, time.UTC), 1200, "DBIT", "Groceries", 4800)
	// prevPartialSpend window is [Aug 1, Aug 15) - only this one counts.
	seedTransactionWithBalance(t, db, accountID, time.Date(2026, 8, 10, 0, 0, 0, 0, time.UTC), 900, "DBIT", "Groceries", 4600)
	// After Aug 15, so excluded from prevPartialSpend but still becomes
	// the "balance at month start" snapshot (latest before Sept 1).
	seedTransactionWithBalance(t, db, accountID, time.Date(2026, 8, 20, 0, 0, 0, 0, time.UTC), 100, "DBIT", "Groceries", 4400)
	// This month: 200 + 300 = 500 total, both Groceries.
	seedTransactionWithBalance(t, db, accountID, time.Date(2026, 9, 5, 0, 0, 0, 0, time.UTC), 200, "DBIT", "Groceries", 4200)
	seedTransactionWithBalance(t, db, accountID, time.Date(2026, 9, 12, 0, 0, 0, 0, time.UTC), 300, "DBIT", "Groceries", 3900)

	summary, err := svc.computeExpensesSummary(userID, now)
	if err != nil {
		t.Fatalf("computeExpensesSummary: %v", err)
	}

	checks := []struct {
		name string
		got  float64
		want float64
	}{
		{"CurrentBalance", summary.CurrentBalance, 3900},
		{"ThisMonthSpend", summary.ThisMonthSpend, 500},
		{"AvgMonthlySpend", summary.AvgMonthlySpend, 1000}, // median(1000, 1200, 1000)
		{"GoalsReserve", summary.GoalsReserve, 0},
	}
	for _, c := range checks {
		if diff := c.got - c.want; diff > 0.01 || diff < -0.01 {
			t.Errorf("%s = %.2f, want %.2f", c.name, c.got, c.want)
		}
	}

	if summary.Currency != "PLN" {
		t.Errorf("Currency = %q, want PLN", summary.Currency)
	}
	if summary.MonthTransactionCount != 2 {
		t.Errorf("MonthTransactionCount = %d, want 2 (both September transactions)", summary.MonthTransactionCount)
	}
	if !summary.HasTransactions {
		t.Error("HasTransactions = false, want true")
	}
	if summary.SpendChangePct == nil {
		t.Error("SpendChangePct = nil, want a value (prevPartialSpend was 900 > 0)")
	}
	if len(summary.ByCategory) != 1 || summary.ByCategory[0].Category != "Groceries" || summary.ByCategory[0].Amount != "500.00" {
		t.Errorf("ByCategory = %+v, want [{Groceries 500.00}]", summary.ByCategory)
	}
	if len(summary.BalanceHistory) != 6 {
		t.Errorf("BalanceHistory has %d points, want 6 (every seeded transaction)", len(summary.BalanceHistory))
	}
}

// A new month before its first sync has zero transactions in range, but the
// user obviously has bank data - the page must not read that as "not connected".
func TestComputeExpensesSummary_EmptyCurrentMonthStillHasTransactions(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	accountID := testBankAccount(t, db, userID)
	svc := &Service{DB: db, Goals: &goals.Service{DB: db}, FSQ: fsq.NewService(db, false), Payments: payments.NewService(db)}

	seedTransactionWithBalance(t, db, accountID, time.Date(2026, 9, 29, 0, 0, 0, 0, time.UTC), 50, "DBIT", "Groceries", 1000)

	summary, err := svc.computeExpensesSummary(userID, time.Date(2026, 10, 3, 0, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatalf("computeExpensesSummary: %v", err)
	}
	if !summary.HasTransactions {
		t.Error("HasTransactions = false, want true (a September transaction exists)")
	}
	if summary.MonthTransactionCount != 0 {
		t.Errorf("MonthTransactionCount = %d, want 0", summary.MonthTransactionCount)
	}
	if summary.Currency != "PLN" {
		t.Errorf("Currency = %q, want PLN (must survive an empty month, else the UI falls back to USD)", summary.Currency)
	}
}

func TestComputeExpensesSummary_LeavesOutAccountsInAnotherCurrency(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	plnAccount := testBankAccount(t, db, userID)
	eurAccount := testBankAccount(t, db, userID)
	if _, err := db.Exec(`UPDATE bank_accounts SET currency='EUR' WHERE id=$1`, eurAccount); err != nil {
		t.Fatal(err)
	}
	svc := &Service{DB: db, Goals: &goals.Service{DB: db}, FSQ: fsq.NewService(db, false), Payments: payments.NewService(db)}
	now := time.Date(2026, 9, 15, 0, 0, 0, 0, time.UTC)

	seedTransactionWithBalance(t, db, plnAccount, time.Date(2026, 9, 5, 0, 0, 0, 0, time.UTC), 200, "DBIT", "Groceries", 1000)
	if _, err := db.Exec(
		`INSERT INTO bank_transactions
		   (id, account_id, external_id, booking_date, amount, currency, credit_debit, category, balance_after_amount, balance_after_currency, created_at)
		 VALUES ($1,$2,$3,'2026-09-06',50,'EUR','DBIT','Groceries',777,'EUR',now())`,
		uuid.New(), eurAccount, uuid.New().String(),
	); err != nil {
		t.Fatal(err)
	}

	summary, err := svc.computeExpensesSummary(userID, now)
	if err != nil {
		t.Fatal(err)
	}
	if summary.Currency != "PLN" {
		t.Errorf("Currency = %q, want the user's PLN", summary.Currency)
	}
	if summary.ExcludedAccounts != 1 {
		t.Errorf("ExcludedAccounts = %d, want 1", summary.ExcludedAccounts)
	}
	if summary.ThisMonthSpend != 200 {
		t.Errorf("ThisMonthSpend = %v, want 200 (the EUR row must not be added)", summary.ThisMonthSpend)
	}
	if summary.CurrentBalance != 1000 {
		t.Errorf("CurrentBalance = %v, want 1000 (the EUR account must not be summed)", summary.CurrentBalance)
	}
}
