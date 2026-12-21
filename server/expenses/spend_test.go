package expenses

// Pure unit tests for spendLedger's business logic - eligibility,
// aggregation, the median "typical month" statistic, and internal-transfer
// detection. None of this needs a database: fetchSpendLedger (spend_fetch_
// test.go) is the only DB-touching piece, tested separately for wiring
// only. That split is the whole point of concentrating the spend-eligible
// query into spendLedger - every bug this logic has ever had (the zero-
// spend-month bug, the outlier-skewed mean, the debtor-IBAN self-match
// mistake) is now a five-second table-driven test instead of a live-DB
// debugging session.

import (
	"database/sql"
	"strconv"
	"testing"
	"time"

	"github.com/google/uuid"
)

func day(year int, month time.Month, d int) time.Time {
	return time.Date(year, month, d, 0, 0, 0, 0, time.UTC)
}

func nullStr(s string) sql.NullString {
	if s == "" {
		return sql.NullString{}
	}
	return sql.NullString{String: s, Valid: true}
}

func TestIsInternalTransfer(t *testing.T) {
	accountA := uuid.New()
	accountB := uuid.New()
	const ibanA = "PL00000000000000000000000001"
	const ibanB = "PL00000000000000000000000002"
	const otherPersonIBAN = "PL00000000000000000000000099"
	ownIBANs := map[uuid.UUID]string{accountA: ibanA, accountB: ibanB}

	t.Run("self IBAN is not mistaken for internal transfer", func(t *testing.T) {
		// A real DBIT transaction's debtor_iban is routinely its own
		// account's IBAN (you're always the debtor on your own debit) -
		// this must not be mistaken for a transfer to another tracked
		// account, or every transaction on a single-account user would be
		// wrongly excluded from spend.
		if isInternalTransfer(accountA, nullStr(ibanA), nullStr(""), ownIBANs) {
			t.Error("got true, want false - matching only against the transaction's own account")
		}
	})

	t.Run("real internal transfer between own accounts is detected", func(t *testing.T) {
		if !isInternalTransfer(accountA, nullStr(ibanA), nullStr(ibanB), ownIBANs) {
			t.Error("got false, want true - creditor_iban matches a different tracked account")
		}
	})

	t.Run("transfer to another person is not internal", func(t *testing.T) {
		if isInternalTransfer(accountA, nullStr(ibanA), nullStr(otherPersonIBAN), ownIBANs) {
			t.Error("got true, want false - the other IBAN belongs to nobody tracked")
		}
	})

	t.Run("no IBAN data at all is not internal", func(t *testing.T) {
		if isInternalTransfer(accountA, sql.NullString{}, sql.NullString{}, ownIBANs) {
			t.Error("got true, want false")
		}
	})
}

func TestSpendLedger_MonthTotals(t *testing.T) {
	accountID := uuid.New()
	ledger := spendLedger{transactions: []spendTx{
		{accountID: accountID, bookingDate: day(2026, 9, 5), category: "Groceries", amount: 100, creditDebit: "DBIT", currency: "PLN"},
		{accountID: accountID, bookingDate: day(2026, 9, 10), category: "Income", amount: 5000, creditDebit: "CRDT", currency: "PLN"},
		{accountID: accountID, bookingDate: day(2026, 9, 15), category: "Other", amount: 50, creditDebit: "DBIT", currency: "PLN", isInternalTransfer: true},
		{accountID: accountID, bookingDate: day(2026, 8, 20), category: "Groceries", amount: 999, creditDebit: "DBIT", currency: "PLN"}, // out of range
	}}

	spend, count := ledger.monthTotals(day(2026, 9, 1), day(2026, 10, 1))
	if spend != 100 {
		t.Errorf("spend = %.2f, want 100.00 (only the eligible DBIT counts; CRDT and the internal transfer don't)", spend)
	}
	// count considers every transaction in range regardless of direction
	// or eligibility - it's an "any activity this month" gate, not a spend
	// measure (see spendChangePct in GetExpensesSummary).
	if count != 3 {
		t.Errorf("count = %d, want 3 (all September transactions, including the CRDT and the internal transfer)", count)
	}
}

func TestSpendLedger_EligibleSpend(t *testing.T) {
	accountID := uuid.New()
	ledger := spendLedger{transactions: []spendTx{
		{accountID: accountID, bookingDate: day(2026, 9, 5), amount: 100, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: day(2026, 9, 6), amount: 50, creditDebit: "DBIT", isInternalTransfer: true},
		{accountID: accountID, bookingDate: day(2026, 9, 7), amount: 9999, creditDebit: "CRDT"},
	}}
	got := ledger.eligibleSpend(day(2026, 9, 1), day(2026, 10, 1))
	if got != 100 {
		t.Errorf("eligibleSpend = %.2f, want 100.00", got)
	}
}

func TestSpendLedger_ByCategory(t *testing.T) {
	accountID := uuid.New()
	ledger := spendLedger{transactions: []spendTx{
		{accountID: accountID, bookingDate: day(2026, 9, 1), category: "Dining", amount: 30, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: day(2026, 9, 2), category: "Groceries", amount: 200, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: day(2026, 9, 3), category: "Groceries", amount: 50, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: day(2026, 9, 4), category: "Other", amount: 9999, creditDebit: "DBIT", isInternalTransfer: true},
		{accountID: accountID, bookingDate: day(2026, 9, 5), category: "Income", amount: 5000, creditDebit: "CRDT"},
	}}

	got := ledger.byCategory(day(2026, 9, 1), day(2026, 10, 1))
	if len(got) != 2 {
		t.Fatalf("got %d categories, want 2 (internal transfer and credit excluded): %+v", len(got), got)
	}
	if got[0].Category != "Groceries" || got[0].Amount != "250.00" {
		t.Errorf("got[0] = %+v, want Groceries 250.00 sorted first (highest spend)", got[0])
	}
	if got[1].Category != "Dining" || got[1].Amount != "30.00" {
		t.Errorf("got[1] = %+v, want Dining 30.00", got[1])
	}
}

func TestSpendLedger_ByMonthAndCategory(t *testing.T) {
	accountID := uuid.New()
	ledger := spendLedger{transactions: []spendTx{
		{accountID: accountID, bookingDate: day(2026, 7, 10), category: "Dining", amount: 40, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: day(2026, 8, 5), category: "Groceries", amount: 100, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: day(2026, 8, 6), category: "Groceries", amount: 50, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: day(2026, 6, 1), category: "Dining", amount: 999, creditDebit: "DBIT"}, // before `from`
	}}

	got := ledger.byMonthAndCategory(day(2026, 7, 1), day(2026, 9, 1))
	if len(got) != 2 {
		t.Fatalf("got %d months, want 2 (June excluded, before `from`; September excluded, at `to`): %+v", len(got), got)
	}
	if got[0].Month != "2026-07" || len(got[0].ByCategory) != 1 || got[0].ByCategory[0].Amount != "40.00" {
		t.Errorf("got[0] = %+v, want July with 40.00 Dining", got[0])
	}
	if got[1].Month != "2026-08" || len(got[1].ByCategory) != 1 || got[1].ByCategory[0].Amount != "150.00" {
		t.Errorf("got[1] = %+v, want August with 150.00 Groceries (combined)", got[1])
	}
}

func TestSpendLedger_ByMonthAndCategory_ZeroFillsQuietMonth(t *testing.T) {
	accountID := uuid.New()
	ledger := spendLedger{transactions: []spendTx{
		{accountID: accountID, bookingDate: day(2026, 7, 10), category: "Dining", amount: 40, creditDebit: "DBIT"},
		// August has no eligible transactions at all.
		{accountID: accountID, bookingDate: day(2026, 9, 5), category: "Groceries", amount: 60, creditDebit: "DBIT"},
	}}

	got := ledger.byMonthAndCategory(day(2026, 7, 1), day(2026, 10, 1))
	if len(got) != 3 {
		t.Fatalf("got %d months, want 3 (July, August, September - August included with zero spend): %+v", len(got), got)
	}
	if got[1].Month != "2026-08" || len(got[1].ByCategory) != 0 {
		t.Errorf("got[1] = %+v, want August present with no categories, not omitted", got[1])
	}
}

// ledgerOfMonthlyTotals builds a ledger with one transaction per month key
// ("2026-06") carrying that month's total, so median-test tables can be
// written as amounts-by-month instead of constructing spendTx values by
// hand. A zero amount is a deliberate omission - it means "no transactions
// this month," not "one transaction of zero."
func ledgerOfMonthlyTotals(totals map[string]float64) spendLedger {
	var ledger spendLedger
	for month, amount := range totals {
		if amount == 0 {
			continue
		}
		t, err := time.Parse("2006-01", month)
		if err != nil {
			panic(err)
		}
		ledger.transactions = append(ledger.transactions, spendTx{
			bookingDate: time.Date(t.Year(), t.Month(), 10, 0, 0, 0, 0, time.UTC),
			category:    "Groceries",
			amount:      amount,
			creditDebit: "DBIT",
		})
	}
	return ledger
}

func TestSpendLedger_MedianMonthlySpend_ZeroSpendMonthCountsAsZero(t *testing.T) {
	monthStart := day(2026, 9, 1)
	windowStart := monthStart.AddDate(0, -6, 0)

	// 6 months of history with distinct totals plus one month with zero
	// qualifying spend - it must still be counted as a $0 data point in the
	// distribution, not dropped. Sorted with the zero:
	// [0, 1000, 1500, 2000, 2500, 3000] -> median = avg(1500, 2000) = 1750.
	// If the zero month were silently dropped, only 5 values would remain:
	// [1000, 1500, 2000, 2500, 3000] -> median of 5 = 2000. These two
	// possible outcomes are deliberately distinct so this test can't pass
	// by coincidence either way.
	ledger := ledgerOfMonthlyTotals(map[string]float64{
		"2026-03": 1000, "2026-04": 1500, "2026-05": 2000, "2026-06": 2500, "2026-07": 3000,
		// 2026-08 deliberately has zero transactions.
	})

	median, windowMonths := ledger.medianMonthlySpend(windowStart, monthStart)
	if windowMonths != 6 {
		t.Errorf("windowMonths = %d, want 6 (the zero-spend month must still be counted, not dropped)", windowMonths)
	}
	const wantMedian = 1750.0
	if diff := median - wantMedian; diff > 0.01 || diff < -0.01 {
		t.Errorf("median = %.2f, want %.2f", median, wantMedian)
	}
	const oldBuggyMedian = 2000.0
	if diff := median - oldBuggyMedian; diff > -0.01 && diff < 0.01 {
		t.Errorf("median (%.2f) matches the old buggy zero-drop behavior - regression", median)
	}
}

// TestSpendLedger_MedianMonthlySpend_OneTimeLargeTransactionDoesNotSkewMedian
// is a regression test for a real production case: a user's account
// history began mid-month, and within that first partial month sat a
// single non-recurring 5700 PLN transfer (a one-time gift to a family
// member). With only 3 months of history, a plain mean let that one
// transaction drag "typical monthly spend" up by ~1900 PLN/month - enough
// to turn a healthy safe_to_spend negative. A median must not let one
// outlier month outweigh the other two.
func TestSpendLedger_MedianMonthlySpend_OneTimeLargeTransactionDoesNotSkewMedian(t *testing.T) {
	monthStart := day(2026, 9, 1)
	windowStart := monthStart.AddDate(0, -3, 0)
	accountID := uuid.New()

	ledger := spendLedger{transactions: []spendTx{
		{accountID: accountID, bookingDate: day(2026, 6, 16), amount: 3892.66, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: day(2026, 6, 16), amount: 5700.00, creditDebit: "DBIT"}, // the outlier
		{accountID: accountID, bookingDate: day(2026, 7, 10), amount: 8679.62, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: day(2026, 8, 10), amount: 9500.50, creditDebit: "DBIT"},
	}}

	median, windowMonths := ledger.medianMonthlySpend(windowStart, monthStart)
	if windowMonths != 3 {
		t.Fatalf("windowMonths = %d, want 3", windowMonths)
	}
	// Sorted month totals: [8679.62, 9500.50, 9592.66] -> median = 9500.50,
	// entirely excluding the outlier month's inflated total from the point
	// estimate. A plain mean here would have been ~9257.59.
	const wantMedian = 9500.50
	if diff := median - wantMedian; diff > 0.01 || diff < -0.01 {
		t.Errorf("median = %.2f, want %.2f", median, wantMedian)
	}
	const oldMeanWithOutlier = 9257.59
	if diff := median - oldMeanWithOutlier; diff > -0.01 && diff < 0.01 {
		t.Errorf("median (%.2f) matches the old outlier-skewed mean - regression", median)
	}
}

func TestSpendLedger_MedianMonthlySpend_NewUserGetsNoPhantomZeroMonths(t *testing.T) {
	monthStart := day(2026, 9, 1)
	windowStart := monthStart.AddDate(0, -6, 0)

	// Only 2 months of real history, well inside the 6-month window - a
	// brand-new user must not have the 4 months before their first
	// transaction counted as phantom $0 months, which would understate
	// their median.
	ledger := ledgerOfMonthlyTotals(map[string]float64{"2026-07": 1000, "2026-08": 1000})

	median, windowMonths := ledger.medianMonthlySpend(windowStart, monthStart)
	if windowMonths != 2 {
		t.Errorf("windowMonths = %d, want 2 (no phantom pre-history zero months)", windowMonths)
	}
	if diff := median - 1000.0; diff > 0.01 || diff < -0.01 {
		t.Errorf("median = %.2f, want 1000.00", median)
	}
}

func TestSpendLedger_MedianMonthlySpend_NoHistoryAtAll(t *testing.T) {
	monthStart := day(2026, 9, 1)
	windowStart := monthStart.AddDate(0, -6, 0)

	var ledger spendLedger // no transactions at all
	median, windowMonths := ledger.medianMonthlySpend(windowStart, monthStart)
	if windowMonths != 0 {
		t.Errorf("windowMonths = %d, want 0", windowMonths)
	}
	if median != 0 {
		t.Errorf("median = %.2f, want 0", median)
	}
}

// TestDateBoundaries_CrossZoneComparisonIsCorrect guards against comparing
// tx.bookingDate (always UTC midnight, straight off a DATE column) as a
// raw instant against boundaries built in a named zone (moneyfmt.
// WarsawLocation, in GetExpensesSummary) instead of normalizing to a bare
// calendar date first. Poland's offset is always positive (+1/+2h), which
// happens to make raw-instant comparison produce the right answer for
// Warsaw specifically - so a Warsaw-only test can't actually distinguish
// "correct by construction" from "correct by coincidence of this one
// zone's sign." A synthetic negative-offset zone (like any US timezone)
// exposes the real failure mode: local midnight of a day falls AFTER UTC
// midnight of that same day, so a raw-instant comparison wrongly excludes
// the first UTC-midnight instant of an inclusive `from` boundary.
func TestDateBoundaries_CrossZoneComparisonIsCorrect(t *testing.T) {
	negativeOffset := time.FixedZone("UTC-5", -5*60*60)
	localMonthStart := time.Date(2026, 9, 1, 0, 0, 0, 0, negativeOffset)
	localMonthEnd := localMonthStart.AddDate(0, 1, 0)
	accountID := uuid.New()

	ledger := spendLedger{transactions: []spendTx{
		{accountID: accountID, bookingDate: time.Date(2026, 8, 31, 0, 0, 0, 0, time.UTC), amount: 111, creditDebit: "DBIT"}, // day before the month - must be excluded
		{accountID: accountID, bookingDate: time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC), amount: 222, creditDebit: "DBIT"},  // first day of the month - must be included
		{accountID: accountID, bookingDate: time.Date(2026, 9, 30, 0, 0, 0, 0, time.UTC), amount: 333, creditDebit: "DBIT"}, // last day of the month - must be included
		{accountID: accountID, bookingDate: time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC), amount: 444, creditDebit: "DBIT"}, // first day of next month - must be excluded
	}}

	spend, count := ledger.monthTotals(localMonthStart, localMonthEnd)
	if count != 2 {
		t.Fatalf("count = %d, want 2 (only Sep 1 and Sep 30) - a raw-instant comparison would wrongly exclude Sep 1", count)
	}
	if diff := spend - 555; diff > 0.01 || diff < -0.01 {
		t.Errorf("spend = %.2f, want 555.00 (222 + 333)", spend)
	}
}

// The Warsaw-specific case is still worth pinning explicitly since it's
// the zone GetExpensesSummary actually uses - a positive offset happens
// not to trigger the bug above, so this test's job is just to confirm
// that stays true, not to catch a regression on its own.
func warsaw(t *testing.T) *time.Location {
	t.Helper()
	loc, err := time.LoadLocation("Europe/Warsaw")
	if err != nil {
		t.Fatal(err)
	}
	return loc
}

func TestDateBoundaries_WarsawOffsetProducesCorrectBoundaries(t *testing.T) {
	warsawMonthStart := time.Date(2026, 9, 1, 0, 0, 0, 0, warsaw(t))
	warsawMonthEnd := warsawMonthStart.AddDate(0, 1, 0)
	accountID := uuid.New()

	ledger := spendLedger{transactions: []spendTx{
		{accountID: accountID, bookingDate: time.Date(2026, 8, 31, 0, 0, 0, 0, time.UTC), amount: 111, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC), amount: 222, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: time.Date(2026, 9, 30, 0, 0, 0, 0, time.UTC), amount: 333, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC), amount: 444, creditDebit: "DBIT"},
	}}

	spend, count := ledger.monthTotals(warsawMonthStart, warsawMonthEnd)
	if count != 2 {
		t.Fatalf("count = %d, want 2 (only Sep 1 and Sep 30)", count)
	}
	if diff := spend - 555; diff > 0.01 || diff < -0.01 {
		t.Errorf("spend = %.2f, want 555.00 (222 + 333)", spend)
	}
}

// Money moved counts as spend only as far as it didn't come back, in its
// own category and month - repaid next month, it's no spend this month.
func TestSpendLedger_SettlesMoneyMoved(t *testing.T) {
	tx := func(d time.Time, amount float64, creditDebit, category, payee string) spendTx {
		return spendTx{bookingDate: d, amount: amount, creditDebit: creditDebit, category: category, payee: payee}
	}
	adjust := func(d time.Time, amount float64, creditDebit string) spendTx {
		return spendTx{bookingDate: d, amount: amount, creditDebit: creditDebit, category: "Cash", adjustment: true}
	}
	ledger := spendLedger{transactions: []spendTx{
		tx(day(2026, 9, 28), 1000, "DBIT", "Transfer", "Anna"),     // lent at the end of September
		tx(day(2026, 10, 3), 1000, "CRDT", "Transfer", "Anna"),     // repaid in October
		tx(day(2026, 10, 5), 500, "DBIT", "Debt & Loans", "Piotr"), // lent, 200 back: 300 spent
		tx(day(2026, 10, 25), 200, "CRDT", "Transfer", "Piotr"),
		tx(day(2026, 10, 10), 400, "DBIT", "Cash", "ATM withdrawal"), // taken out, stated in cash
		adjust(day(2026, 10, 10), 400, "CRDT"),
		adjust(day(2026, 10, 20), 150, "DBIT"), // cash spent, never logged
		tx(day(2026, 10, 12), 80, "DBIT", "Groceries", "Shop"),
		tx(day(2026, 10, 14), 80, "CRDT", "Transfer", "Ola"), // cancels the nearest money moved, never a purchase
	}}
	ledger.settle()

	if got := ledger.eligibleSpend(day(2026, 9, 1), day(2026, 10, 1)); got != 0 {
		t.Errorf("September spend %.2f, want 0: the loan came back", got)
	}
	got := map[string]float64{}
	for _, c := range ledger.byCategory(day(2026, 10, 1), day(2026, 11, 1)) {
		got[c.Category] = parseAmount(t, c.Amount)
	}
	want := map[string]float64{"Debt & Loans": 300, "Cash": 70, "Groceries": 80}
	if len(got) != len(want) {
		t.Errorf("October by category %v, want %v", got, want)
	}
	for c, w := range want {
		if got[c] != w {
			t.Errorf("October %s %.2f, want %.2f", c, got[c], w)
		}
	}
	if _, count := ledger.monthTotals(day(2026, 10, 1), day(2026, 11, 1)); count != 6 {
		t.Errorf("October count %d, want 6: a cash balance change isn't a transaction", count)
	}
}

func parseAmount(t *testing.T, s string) float64 {
	t.Helper()
	v, err := strconv.ParseFloat(s, 64)
	if err != nil {
		t.Fatal(err)
	}
	return v
}
