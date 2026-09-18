package expenses

// Pure unit tests for the safe-to-spend projection: safeToSpendProjection
// itself (no DB), and spendLedger.projectSpend, which feeds it (also no
// DB - it's plain arithmetic over an in-memory spendLedger, same pattern
// as spend_test.go).

import (
	"testing"

	"github.com/google/uuid"
)

func TestSafeToSpendProjection(t *testing.T) {
	const epsilon = 0.01

	cases := []struct {
		name               string
		currentBalance     float64
		discretionary      float64
		unfiredLumpSum     float64
		savingsReserve     float64
		daysElapsed        int
		daysInMonth        int
		wantSafeToSpend    float64
		wantExpectedRemain float64
	}{
		{
			name:               "day 1 of 31 - nearly the full discretionary median still applies",
			currentBalance:     5000,
			discretionary:      3100,
			daysElapsed:        1,
			daysInMonth:        31,
			wantExpectedRemain: 3100.0 / 31 * 30,
			wantSafeToSpend:    5000 - (3100.0 / 31 * 30),
		},
		{
			name:               "day 15 of 30 - about half the discretionary median remains",
			currentBalance:     5000,
			discretionary:      3000,
			daysElapsed:        15,
			daysInMonth:        30,
			wantExpectedRemain: 1500,
			wantSafeToSpend:    3500,
		},
		{
			name:               "last day of month - nothing discretionary left to project",
			currentBalance:     2000,
			discretionary:      3000,
			daysElapsed:        30,
			daysInMonth:        30,
			wantExpectedRemain: 0,
			wantSafeToSpend:    2000,
		},
		{
			name:               "reported bug scenario - mid-month should no longer go falsely negative",
			currentBalance:     4008.66,
			discretionary:      4099.44,
			daysElapsed:        14,
			daysInMonth:        30,
			wantExpectedRemain: 4099.44 / 30 * 16,
			wantSafeToSpend:    4008.66 - (4099.44 / 30 * 16),
		},
		{
			name:               "28-day february - no hardcoded 30/31 assumption",
			currentBalance:     1000,
			discretionary:      2800,
			daysElapsed:        14,
			daysInMonth:        28,
			wantExpectedRemain: 1400,
			wantSafeToSpend:    -400,
		},
		{
			name:               "no spend history - only savings reserved",
			currentBalance:     1000,
			savingsReserve:     200,
			daysElapsed:        10,
			daysInMonth:        30,
			wantExpectedRemain: 0,
			wantSafeToSpend:    800,
		},
		{
			name:               "savings reserve is not pace-adjusted",
			currentBalance:     1000,
			savingsReserve:     300,
			daysElapsed:        1,
			daysInMonth:        30,
			wantExpectedRemain: 0,
			wantSafeToSpend:    700,
		},
		{
			name:               "negative balance stays coherent",
			currentBalance:     -200,
			discretionary:      3000,
			daysElapsed:        25,
			daysInMonth:        30,
			wantExpectedRemain: 500,
			wantSafeToSpend:    -700,
		},
		{
			name:               "unfired lump sum is added in full, not pro-rated",
			currentBalance:     5000,
			discretionary:      0,
			unfiredLumpSum:     1200,
			daysElapsed:        29,
			daysInMonth:        30,
			wantExpectedRemain: 1200,
			wantSafeToSpend:    3800,
		},
		{
			name:               "fired lump sum contributes nothing further",
			currentBalance:     5000,
			discretionary:      0,
			unfiredLumpSum:     0, // already fired this month, so 0 passed in
			daysElapsed:        1,
			daysInMonth:        30,
			wantExpectedRemain: 0,
			wantSafeToSpend:    5000,
		},
		{
			name:               "discretionary pacing and lump sum combine additively",
			currentBalance:     10000,
			discretionary:      3000,
			unfiredLumpSum:     1200,
			daysElapsed:        15,
			daysInMonth:        30,
			wantExpectedRemain: 1500 + 1200,
			wantSafeToSpend:    10000 - 1500 - 1200,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			safeToSpend, expectedRemaining := safeToSpendProjection(
				tc.currentBalance, tc.discretionary, tc.unfiredLumpSum, tc.savingsReserve, tc.daysElapsed, tc.daysInMonth,
			)
			if diff := safeToSpend - tc.wantSafeToSpend; diff > epsilon || diff < -epsilon {
				t.Errorf("safeToSpend = %.4f, want %.4f", safeToSpend, tc.wantSafeToSpend)
			}
			if diff := expectedRemaining - tc.wantExpectedRemain; diff > epsilon || diff < -epsilon {
				t.Errorf("expectedRemainingSpend = %.4f, want %.4f", expectedRemaining, tc.wantExpectedRemain)
			}
		})
	}
}

// TestSafeToSpendProjection_MidMonth_ImprovesOnFlatAverage pins the actual
// regression: the old flat formula (currentBalance - avgMonthlySpend -
// savingsReserve) double-counts once a chunk of the month has already
// passed, since currentBalance already reflects that spending. The new
// pro-rated formula must land strictly above the old one whenever
// daysElapsed > 0, and the two must converge on day 1 (nothing spent yet,
// so pro-rating barely changes anything). No lump-sum categories in this
// scenario, matching the original bug report exactly.
func TestSafeToSpendProjection_MidMonth_ImprovesOnFlatAverage(t *testing.T) {
	currentBalance := 4008.66
	discretionary := 4099.44
	daysInMonth := 30
	oldFlatFormula := currentBalance - discretionary // the reported bug: -90.78

	day1, _ := safeToSpendProjection(currentBalance, discretionary, 0, 0, 1, daysInMonth)
	day14, _ := safeToSpendProjection(currentBalance, discretionary, 0, 0, 14, daysInMonth)
	day29, _ := safeToSpendProjection(currentBalance, discretionary, 0, 0, 29, daysInMonth)

	if day14 <= oldFlatFormula {
		t.Fatalf("day 14 safeToSpend (%.2f) should be greater than the old flat formula (%.2f)", day14, oldFlatFormula)
	}
	if day29 <= day14 {
		t.Fatalf("safeToSpend should keep increasing as the month progresses: day14=%.2f day29=%.2f", day14, day29)
	}
	if day14 <= day1 {
		t.Fatalf("safeToSpend should increase from day 1 (%.2f) to day 14 (%.2f) as less spend remains to project", day1, day14)
	}
	if day14 <= 0 {
		t.Fatalf("day 14 safeToSpend should no longer be falsely negative, got %.2f", day14)
	}
}

func TestSpendLedger_ProjectSpend(t *testing.T) {
	accountID := uuid.New()
	monthStart := day(2026, 9, 1)
	windowStart := monthStart.AddDate(0, -3, 0)

	// 3 months of history:
	//   Groceries (discretionary): 500, 600, 700 -> median 600
	//   Debt & Loans (lump-sum):   1000 every month -> median 1000
	//   Bills & Subscriptions (lump-sum): 300, 300, 300 -> median 300
	ledger := spendLedger{transactions: []spendTx{
		{accountID: accountID, bookingDate: day(2026, 6, 5), category: "Groceries", amount: 500, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: day(2026, 7, 5), category: "Groceries", amount: 600, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: day(2026, 8, 5), category: "Groceries", amount: 700, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: day(2026, 6, 6), category: "Debt & Loans", amount: 1000, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: day(2026, 7, 6), category: "Debt & Loans", amount: 1000, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: day(2026, 8, 6), category: "Debt & Loans", amount: 1000, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: day(2026, 6, 4), category: "Bills & Subscriptions", amount: 300, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: day(2026, 7, 4), category: "Bills & Subscriptions", amount: 300, creditDebit: "DBIT"},
		{accountID: accountID, bookingDate: day(2026, 8, 4), category: "Bills & Subscriptions", amount: 300, creditDebit: "DBIT"},
	}}

	t.Run("neither lump-sum category has fired yet this month", func(t *testing.T) {
		discretionary, avgMonthly, unfired, windowMonths := ledger.projectSpend(windowStart, monthStart, map[string]bool{})
		if diff := discretionary - 600; diff > 0.01 || diff < -0.01 {
			t.Errorf("discretionary = %.2f, want 600.00", discretionary)
		}
		if diff := avgMonthly - 1900; diff > 0.01 || diff < -0.01 { // 600 + 1000 + 300
			t.Errorf("avgMonthly = %.2f, want 1900.00", avgMonthly)
		}
		if diff := unfired - 1300; diff > 0.01 || diff < -0.01 { // 1000 + 300, neither fired
			t.Errorf("unfired = %.2f, want 1300.00 (both lump-sum categories still expected)", unfired)
		}
		if windowMonths != 3 {
			t.Errorf("windowMonths = %d, want 3", windowMonths)
		}
	})

	t.Run("Debt & Loans already fired this month", func(t *testing.T) {
		_, avgMonthly, unfired, _ := ledger.projectSpend(windowStart, monthStart, map[string]bool{"Debt & Loans": true})
		if diff := avgMonthly - 1900; diff > 0.01 || diff < -0.01 {
			t.Errorf("avgMonthly = %.2f, want 1900.00 (unaffected by this month's fired status)", avgMonthly)
		}
		if diff := unfired - 300; diff > 0.01 || diff < -0.01 { // only Bills & Subscriptions still expected
			t.Errorf("unfired = %.2f, want 300.00 (Debt & Loans already fired, only Bills & Subscriptions still expected)", unfired)
		}
	})

	t.Run("both lump-sum categories already fired this month", func(t *testing.T) {
		_, _, unfired, _ := ledger.projectSpend(windowStart, monthStart, map[string]bool{"Debt & Loans": true, "Bills & Subscriptions": true})
		if unfired != 0 {
			t.Errorf("unfired = %.2f, want 0.00 (both already fired)", unfired)
		}
	})
}
