package expenses

// Integration tests for computeView and computeMoney - the whole business
// computation behind GET /bank/expenses/summary and GET /users/me/money,
// exercised directly with a scope (or userID) and a reference time. No echo.Context, no HTTP fixture:
// before Candidate 2 of the architecture review, nobody had ever tested
// GetExpensesSummary as a whole, because the only way in was through the
// full HTTP handler. It still needs a real Postgres (currentBalance,
// balanceAtMonthStart and TotalSetAside aren't pure functions, only
// the spend-ledger arithmetic inside is - see spend_test.go for that), so
// this connects to the same dev Postgres server/main.go uses (see
// server/.env) and skips cleanly if it isn't reachable.

import (
	"context"
	"database/sql"
	"math"
	"testing"
	"time"

	"github.com/devnyxie/relorum/flexible"
	"github.com/devnyxie/relorum/fsq"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/income"
	"github.com/devnyxie/relorum/payments"
	"github.com/devnyxie/relorum/scope"
	"github.com/devnyxie/relorum/wishes"
	"github.com/google/uuid"
)

func seedTransactionWithBalance(t *testing.T, db *sql.DB, accountID uuid.UUID, bookingDate time.Time, amount float64, creditDebit, category string, balanceAfter float64) {
	t.Helper()
	_, err := db.Exec(
		`INSERT INTO transactions
		   (id, account_id, external_id, booking_date, amount, currency, credit_debit, category, balance_after_amount, balance_after_currency, created_at)
		 VALUES ($1,$2,$3,$4,$5,'PLN',$6,$7,$8,'PLN',now())`,
		uuid.New(), accountID, uuid.New().String(), bookingDate.Format("2006-01-02"), amount, creditDebit, category, balanceAfter,
	)
	if err != nil {
		t.Fatalf("seeding transaction with balance: %v", err)
	}
}

func newTestService(db *sql.DB) *Service {
	rates := fx.NewService(db)
	return &Service{DB: db, Wishes: &wishes.Service{DB: db, FX: rates}, FSQ: fsq.NewService(db), Payments: payments.NewService(db), FX: rates}
}

func overview(t *testing.T, svc *Service, userID uuid.UUID, now time.Time) expensesView {
	t.Helper()
	sc, err := scope.All(svc.DB, userID)
	if err != nil {
		t.Fatalf("scope: %v", err)
	}
	view, err := svc.computeView(context.Background(), sc, now)
	if err != nil {
		t.Fatalf("computeView: %v", err)
	}
	return view
}

func bankView(t *testing.T, svc *Service, userID, accountID uuid.UUID, now time.Time) expensesView {
	t.Helper()
	var connectionID uuid.UUID
	if err := svc.DB.QueryRow(`SELECT connection_id FROM accounts WHERE id=$1`, accountID).Scan(&connectionID); err != nil {
		t.Fatal(err)
	}
	sc, err := scope.Bank(svc.DB, userID, connectionID)
	if err != nil {
		t.Fatalf("scope: %v", err)
	}
	view, err := svc.computeView(context.Background(), sc, now)
	if err != nil {
		t.Fatalf("computeView: %v", err)
	}
	return view
}

func near(a, b float64) bool { return math.Abs(a-b) < 0.01 }

func TestComputeView_EndToEnd(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	accountID := testBankAccount(t, db, userID)
	svc := newTestService(db)

	// "Now" is fixed (not time.Now()) so this test is fully deterministic:
	// September 15, day 15 of a 30-day month.
	now := time.Date(2026, 9, 15, 0, 0, 0, 0, time.UTC)

	// Median window months: June=1000, July=1200, August=900+100=1000.
	seedTransactionWithBalance(t, db, accountID, time.Date(2026, 6, 10, 0, 0, 0, 0, time.UTC), 1000, "DBIT", "Groceries", 5000)
	seedTransactionWithBalance(t, db, accountID, time.Date(2026, 7, 10, 0, 0, 0, 0, time.UTC), 1200, "DBIT", "Groceries", 4800)
	// prevPartialSpend window is [Aug 1, Aug 15) - only this one counts.
	seedTransactionWithBalance(t, db, accountID, time.Date(2026, 8, 10, 0, 0, 0, 0, time.UTC), 900, "DBIT", "Groceries", 4600)
	seedTransactionWithBalance(t, db, accountID, time.Date(2026, 8, 20, 0, 0, 0, 0, time.UTC), 100, "DBIT", "Groceries", 4400)
	// This month: 200 + 300 = 500 total, both Groceries.
	seedTransactionWithBalance(t, db, accountID, time.Date(2026, 9, 5, 0, 0, 0, 0, time.UTC), 200, "DBIT", "Groceries", 4200)
	seedTransactionWithBalance(t, db, accountID, time.Date(2026, 9, 12, 0, 0, 0, 0, time.UTC), 300, "DBIT", "Groceries", 3900)

	view := overview(t, svc, userID, now)
	if !near(view.CurrentBalance, 3900) || !near(view.ThisMonthSpend, 500) {
		t.Errorf("balance %.2f, spend %.2f; want 3900 and 500", view.CurrentBalance, view.ThisMonthSpend)
	}
	if view.Currency != "PLN" || view.Converted {
		t.Errorf("Currency = %q converted=%v, want PLN, not converted", view.Currency, view.Converted)
	}
	if view.MonthTransactionCount != 2 {
		t.Errorf("MonthTransactionCount = %d, want 2 (both September transactions)", view.MonthTransactionCount)
	}
	if !view.HasTransactions {
		t.Error("HasTransactions = false, want true")
	}
	if view.SpendChangePct == nil {
		t.Error("SpendChangePct = nil, want a value (prevPartialSpend was 900 > 0)")
	}
	// June's data starts on the 10th, so the trend begins with July.
	if len(view.MonthlyTrend) != 3 || view.MonthlyTrend[0].Month != "2026-07" {
		t.Fatalf("MonthlyTrend = %+v, want July to September", view.MonthlyTrend)
	}
	if got := view.MonthlyTrend[2].ByCategory; len(got) != 1 || got[0].Category != "Groceries" || got[0].Amount != "500.00" {
		t.Errorf("this month by category = %+v, want [{Groceries 500.00}]", got)
	}
	if len(view.BalanceHistory) != 6 {
		t.Errorf("BalanceHistory has %d points, want 6 (every seeded transaction)", len(view.BalanceHistory))
	}

	m, err := svc.computeMoney(context.Background(), userID, now)
	if err != nil {
		t.Fatalf("computeMoney: %v", err)
	}
	if !near(m.CurrentBalance, 3900) || m.SetAside != 0 || m.Flexible != nil || m.FlexibleStatus != flexibleNeedsSetup {
		t.Errorf("money = %+v, want balance 3900, no reserve, Flexible waiting for a payday", m)
	}

	// Payday still ahead of both the data (Sep 12) and today (Sep 15).
	day := 28
	if _, err := income.Save(db, userID, income.Source{Name: "Salary", Schedule: flexible.Monthly, DayOfMonth: &day}); err != nil {
		t.Fatal(err)
	}
	m, err = svc.computeMoney(context.Background(), userID, now)
	if err != nil {
		t.Fatalf("computeMoney: %v", err)
	}
	if m.FlexibleStatus != flexibleReady || m.Flexible == nil || !near(m.Flexible.TypicalMonthSpend, 1000) {
		t.Errorf("money = %+v, want Flexible ready with typical month 1000 (median of 1000, 1200, 1000)", m)
	}
}

// A new month before its first sync has zero transactions in range, but the
// user obviously has bank data - the page must not read that as "not connected".
func TestComputeView_EmptyCurrentMonthStillHasTransactions(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	accountID := testBankAccount(t, db, userID)
	svc := newTestService(db)

	seedTransactionWithBalance(t, db, accountID, time.Date(2026, 9, 29, 0, 0, 0, 0, time.UTC), 50, "DBIT", "Groceries", 1000)

	view := overview(t, svc, userID, time.Date(2026, 10, 3, 0, 0, 0, 0, time.UTC))
	if !view.HasTransactions {
		t.Error("HasTransactions = false, want true (a September transaction exists)")
	}
	if view.MonthTransactionCount != 0 {
		t.Errorf("MonthTransactionCount = %d, want 0", view.MonthTransactionCount)
	}
	if view.Currency != "PLN" {
		t.Errorf("Currency = %q, want PLN (must survive an empty month, else the UI falls back to USD)", view.Currency)
	}
}

// The Overview adds a EUR bank at each day's rate; that bank's own tab
// stays in EUR; money (wishes, Flexible) is the converted total.
func TestComputeView_ConvertsOtherCurrenciesIntoTheOverview(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	plnAccount := testBankAccount(t, db, userID)
	eurAccount := testBankAccount(t, db, userID)
	if _, err := db.Exec(`UPDATE accounts SET currency='EUR' WHERE id=$1`, eurAccount); err != nil {
		t.Fatal(err)
	}
	svc := newTestService(db)
	now := time.Date(2026, 9, 15, 0, 0, 0, 0, time.UTC)

	seedTransactionWithBalance(t, db, plnAccount, time.Date(2026, 9, 5, 0, 0, 0, 0, time.UTC), 200, "DBIT", "Groceries", 1000)
	if _, err := db.Exec(
		`INSERT INTO transactions
		   (id, account_id, external_id, booking_date, amount, currency, credit_debit, category, balance_after_amount, balance_after_currency, created_at)
		 VALUES ($1,$2,$3,'2026-09-07',50,'EUR','DBIT','Groceries',777,'EUR',now())`,
		uuid.New(), eurAccount, uuid.New().String(),
	); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	spendRate, err := svc.FX.Rate(ctx, "EUR", "PLN", time.Date(2026, 9, 7, 0, 0, 0, 0, time.UTC))
	if err != nil {
		t.Skipf("no EUR/PLN rate synced for September 2026: %v", err)
	}
	todayRate, err := svc.FX.Rate(ctx, "EUR", "PLN", now)
	if err != nil {
		t.Fatal(err)
	}

	all := overview(t, svc, userID, now)
	if all.Currency != "PLN" || !all.Converted || all.ExcludedAccounts != 0 {
		t.Errorf("overview currency %q converted=%v excluded=%d, want PLN, converted, none excluded", all.Currency, all.Converted, all.ExcludedAccounts)
	}
	if want := 200 + 50*spendRate.Value.InexactFloat64(); !near(all.ThisMonthSpend, want) {
		t.Errorf("overview spend = %.2f, want %.2f (EUR at the 7 Sep rate)", all.ThisMonthSpend, want)
	}
	if want := 1000 + 777*todayRate.Value.InexactFloat64(); !near(all.CurrentBalance, want) {
		t.Errorf("overview balance = %.2f, want %.2f (EUR at today's rate)", all.CurrentBalance, want)
	}

	eur := bankView(t, svc, userID, eurAccount, now)
	if eur.Currency != "EUR" || eur.Converted || !near(eur.ThisMonthSpend, 50) || !near(eur.CurrentBalance, 777) {
		t.Errorf("EUR bank = %s %.2f spent, %.2f balance, converted=%v; want EUR 50 / 777 native", eur.Currency, eur.ThisMonthSpend, eur.CurrentBalance, eur.Converted)
	}

	m, err := svc.computeMoney(ctx, userID, now)
	if err != nil {
		t.Fatal(err)
	}
	if !near(m.CurrentBalance, all.CurrentBalance) || m.Currency != "PLN" {
		t.Errorf("money balance = %.2f %s, want the overview's %.2f PLN", m.CurrentBalance, m.Currency, all.CurrentBalance)
	}
}

// A currency no rate source quotes can't be added: it's counted, not summed.
func TestComputeView_ExcludesAnUnratedCurrency(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	plnAccount := testBankAccount(t, db, userID)
	oddAccount := testBankAccount(t, db, userID)
	if _, err := db.Exec(`INSERT INTO currencies (code, name, minor_units) VALUES ('QZX', 'QZX', 2) ON CONFLICT DO NOTHING`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		db.Exec(`DELETE FROM transactions WHERE account_id=$1`, oddAccount)
		db.Exec(`DELETE FROM accounts WHERE id=$1`, oddAccount)
		db.Exec(`DELETE FROM currencies WHERE code='QZX'`)
	})
	if _, err := db.Exec(`UPDATE accounts SET currency='QZX' WHERE id=$1`, oddAccount); err != nil {
		t.Fatal(err)
	}
	seedTransactionWithBalance(t, db, plnAccount, time.Date(2026, 9, 5, 0, 0, 0, 0, time.UTC), 200, "DBIT", "Groceries", 1000)

	view := overview(t, newTestService(db), userID, time.Date(2026, 9, 15, 0, 0, 0, 0, time.UTC))
	if view.ExcludedAccounts != 1 || !near(view.CurrentBalance, 1000) {
		t.Errorf("excluded=%d balance=%.2f, want 1 excluded and only the PLN 1000", view.ExcludedAccounts, view.CurrentBalance)
	}
}
