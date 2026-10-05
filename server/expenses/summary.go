package expenses

// computeExpensesSummary is the entire business computation behind GET
// /bank/expenses/summary, kept independent of echo.Context so it can be
// tested with just a userID and a reference time - no HTTP fixture
// required. Before this, every test in this module's history had to
// target a piece manually pulled out of GetExpensesSummary (the spend
// ledger) precisely because the orchestration
// itself had no interface a test could call. GetExpensesSummary is now
// just: extract userID, call this, map the typed result to JSON.
//
// Returns typed values (float64, int, time), not the JSON response's
// pre-formatted strings - formatting happens once, at the HTTP edge, in
// GetExpensesSummary. ByCategory/MonthlyTrend/BalanceHistory are the
// exception: those were already JSON-shaped DTOs before this module
// existed (categoryAmount.Amount is a string by design, reused directly
// in the response), so they're passed through unchanged rather than
// re-litigating an interface Candidate 1 already shipped and tested.

import (
	"fmt"
	"time"

	"github.com/devnyxie/relorum/balance"
	"github.com/devnyxie/relorum/moneyfmt"
	"github.com/google/uuid"
)

type expensesSummary struct {
	ThisMonthSpend  float64
	SpendChangePct  *float64
	CurrentBalance  float64
	PendingAmount   float64
	AvgMonthlySpend float64
	GoalsReserve    float64
	Flexible        *flexibleSummary
	Currency        string
	// ExcludedAccounts counts bank accounts in another currency than the
	// user's: their rows are left out of every figure instead of being
	// added to it as if the numbers were comparable.
	ExcludedAccounts int
	// HasTransactions is all-time (the user has bank data at all);
	// MonthTransactionCount is this calendar month only. Conflating the two
	// made a new month with no sync yet look like "no bank connected".
	HasTransactions       bool
	MonthTransactionCount int
	ByCategory            []categoryAmount
	MonthlyTrend          []monthlyTrendPoint
	BalanceHistory        []balancePoint
}

func (s *Service) computeExpensesSummary(userID uuid.UUID, now time.Time) (expensesSummary, error) {
	monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location())
	monthEnd := monthStart.AddDate(0, 1, 0)
	// Current month + 2 previous = 3 calendar months, always - see
	// byMonthAndCategory's own comment for why this needs to be a fixed
	// window rather than "however far back until data runs out".
	trendStart := monthStart.AddDate(0, -2, 0)
	avgWindowStart := monthStart.AddDate(0, -6, 0)
	daysElapsed := now.Day()
	prevMonthStart := monthStart.AddDate(0, -1, 0)
	prevWindowEnd := prevMonthStart.AddDate(0, 0, daysElapsed)
	if prevWindowEnd.After(monthStart) {
		prevWindowEnd = monthStart
	}

	ledger, err := s.fetchSpendLedger(userID, avgWindowStart, monthEnd)
	if err != nil {
		return expensesSummary{}, fmt.Errorf("fetching spend ledger: %w", err)
	}

	monthSpend, monthTransactionCount := ledger.monthTotals(monthStart, monthEnd)

	// Same-number-of-days-into-last-month spend, for an apples-to-apples
	// comparison instead of a partial month vs. a full one.
	prevPartialSpend := ledger.eligibleSpend(prevMonthStart, prevWindowEnd)
	var spendChangePct *float64
	if monthTransactionCount > 0 && prevPartialSpend > 0 {
		pct := (monthSpend - prevPartialSpend) / prevPartialSpend * 100
		spendChangePct = &pct
	}

	scope, err := s.currencyScope(userID)
	if err != nil {
		return expensesSummary{}, fmt.Errorf("querying currency scope: %w", err)
	}

	currentBalance, err := balance.Current(s.DB, userID)
	if err != nil {
		return expensesSummary{}, fmt.Errorf("querying current balance: %w", err)
	}

	byCategoryThisMonth := ledger.byCategory(monthStart, monthEnd)
	// A typical month's total spend - the base of Flexible's automatic cushion.
	avgMonthlySpendValue, _ := ledger.medianMonthlySpend(avgWindowStart, monthStart)

	// Sum of every non-completed goal's reserve (see server/goals) -
	// per-goal detail lives in GET /users/me/goals.
	goalsReserve, err := s.Goals.TotalGoalsReserve(userID)
	if err != nil {
		return expensesSummary{}, fmt.Errorf("querying goals reserve: %w", err)
	}

	history, err := balance.History(s.DB, userID)
	if err != nil {
		return expensesSummary{}, fmt.Errorf("querying balance history: %w", err)
	}
	balanceHistory := make([]balancePoint, len(history))
	for i, p := range history {
		balanceHistory[i] = balancePoint{Date: p.Date.Format("2006-01-02"), Balance: moneyfmt.FormatAmount(p.Balance)}
	}

	pendingAmount, err := balance.Pending(s.DB, userID)
	if err != nil {
		return expensesSummary{}, fmt.Errorf("querying pending amount: %w", err)
	}

	customCushion, err := s.customCushion(userID)
	if err != nil {
		return expensesSummary{}, fmt.Errorf("querying flexible cushion: %w", err)
	}

	return expensesSummary{
		ThisMonthSpend:        monthSpend,
		SpendChangePct:        spendChangePct,
		CurrentBalance:        currentBalance,
		PendingAmount:         pendingAmount,
		AvgMonthlySpend:       avgMonthlySpendValue,
		GoalsReserve:          goalsReserve,
		Flexible:              computeFlexible(history, goalsReserve, avgMonthlySpendValue, customCushion, now),
		Currency:              scope.currency,
		ExcludedAccounts:      scope.excludedAccounts,
		HasTransactions:       scope.hasTransactions,
		MonthTransactionCount: monthTransactionCount,
		ByCategory:            byCategoryThisMonth,
		MonthlyTrend:          ledger.byMonthAndCategory(trendStart, monthEnd),
		BalanceHistory:        balanceHistory,
	}, nil
}

// currencyScope is what the summary is denominated in: always the user's own
// currency (the bank's, once one is connected - see server/user/currency.go),
// never inferred from rows. Only accounts in that currency feed the figures;
// the rest are counted so the UI can say they are left out.
type currencyScope struct {
	currency         string
	hasTransactions  bool
	excludedAccounts int
}

func (s *Service) currencyScope(userID uuid.UUID) (currencyScope, error) {
	var scope currencyScope
	err := s.DB.QueryRow(
		`SELECT u.currency,
		        EXISTS (SELECT 1 FROM bank_transactions t
		                JOIN bank_accounts ba ON ba.id = t.account_id
		                JOIN bank_connections bc ON bc.id = ba.connection_id
		                WHERE bc.user_id = u.id AND (ba.currency IS NULL OR ba.currency = u.currency)),
		        (SELECT COUNT(*) FROM bank_accounts ba
		         JOIN bank_connections bc ON bc.id = ba.connection_id
		         WHERE bc.user_id = u.id AND ba.currency <> u.currency)
		 FROM users u WHERE u.id = $1`,
		userID,
	).Scan(&scope.currency, &scope.hasTransactions, &scope.excludedAccounts)
	return scope, err
}
