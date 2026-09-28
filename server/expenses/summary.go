package expenses

// computeExpensesSummary is the entire business computation behind GET
// /bank/expenses/summary, kept independent of echo.Context so it can be
// tested with just a userID and a reference time - no HTTP fixture
// required. Before this, every test in this module's history had to
// target a piece manually pulled out of GetExpensesSummary (safeToSpend-
// Projection, then the spend ledger) precisely because the orchestration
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
	ThisMonthSpend         float64
	SpendChangePct         *float64
	SafeToSpend            float64
	CurrentBalance         float64
	BalanceChangeThisMonth float64
	AvgMonthlySpend        float64
	AvgWindowMonths        int
	ExpectedRemainingSpend float64
	DaysRemaining          int
	GoalsReserve           float64
	Currency               string
	TransactionCount       int
	ByCategory             []categoryAmount
	MonthlyTrend           []monthlyTrendPoint
	BalanceHistory         []balancePoint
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

	monthSpend, currency, transactionCount := ledger.monthTotals(monthStart, monthEnd)

	// Same-number-of-days-into-last-month spend, for an apples-to-apples
	// comparison instead of a partial month vs. a full one.
	prevPartialSpend := ledger.eligibleSpend(prevMonthStart, prevWindowEnd)
	var spendChangePct *float64
	if transactionCount > 0 && prevPartialSpend > 0 {
		pct := (monthSpend - prevPartialSpend) / prevPartialSpend * 100
		spendChangePct = &pct
	}

	currentBalance, err := balance.Current(s.DB, userID)
	if err != nil {
		return expensesSummary{}, fmt.Errorf("querying current balance: %w", err)
	}

	balanceStart, err := s.balanceAtMonthStart(userID, monthStart)
	if err != nil {
		return expensesSummary{}, fmt.Errorf("querying balance at month start: %w", err)
	}
	balanceChangeThisMonth := currentBalance - balanceStart

	// Computed once, reused both to decide which lump-sum categories have
	// already fired this month (below) and as the response's own
	// ByCategory field - the answer to "has this bill fired yet" is
	// already sitting in this result, no separate query needed for it.
	byCategoryThisMonth := ledger.byCategory(monthStart, monthEnd)
	firedThisMonth := make(map[string]bool, len(byCategoryThisMonth))
	for _, c := range byCategoryThisMonth {
		firedThisMonth[c.Category] = true
	}
	discretionaryMedian, avgMonthlySpendValue, unfiredLumpSumTotal, avgWindowMonths := ledger.projectSpend(avgWindowStart, monthStart, firedThisMonth)

	// Sum of every non-completed goal's reserve (see server/goals) -
	// per-goal detail lives in GET /users/me/goals, this endpoint only
	// needs the total to compute "safe to spend".
	goalsReserve, err := s.Goals.TotalGoalsReserve(userID)
	if err != nil {
		return expensesSummary{}, fmt.Errorf("querying goals reserve: %w", err)
	}

	daysInMonth := int(monthEnd.Sub(monthStart).Hours() / 24)
	safeToSpend, expectedRemainingSpend := safeToSpendProjection(currentBalance, discretionaryMedian, unfiredLumpSumTotal, goalsReserve, daysElapsed, daysInMonth)
	daysRemaining := daysInMonth - daysElapsed
	if daysRemaining < 0 {
		daysRemaining = 0
	}

	balanceHistory, err := s.balanceHistory(userID)
	if err != nil {
		return expensesSummary{}, fmt.Errorf("querying balance history: %w", err)
	}

	return expensesSummary{
		ThisMonthSpend:         monthSpend,
		SpendChangePct:         spendChangePct,
		SafeToSpend:            safeToSpend,
		CurrentBalance:         currentBalance,
		BalanceChangeThisMonth: balanceChangeThisMonth,
		AvgMonthlySpend:        avgMonthlySpendValue,
		AvgWindowMonths:        avgWindowMonths,
		ExpectedRemainingSpend: expectedRemainingSpend,
		DaysRemaining:          daysRemaining,
		GoalsReserve:           goalsReserve,
		Currency:               currency,
		TransactionCount:       transactionCount,
		ByCategory:             byCategoryThisMonth,
		MonthlyTrend:           ledger.byMonthAndCategory(trendStart, monthEnd),
		BalanceHistory:         balanceHistory,
	}, nil
}

// balanceHistory returns every synced balance snapshot for a user, in
// booking-date order - not windowed like the spend ledger, cheap and more
// informative to show everything synced.
func (s *Service) balanceHistory(userID uuid.UUID) ([]balancePoint, error) {
	rows, err := s.DB.Query(
		`SELECT t.booking_date, t.balance_after_amount
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND t.balance_after_amount IS NOT NULL AND t.booking_date IS NOT NULL
		 ORDER BY t.booking_date, t.created_at`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	history := []balancePoint{}
	for rows.Next() {
		var date time.Time
		var balance float64
		if err := rows.Scan(&date, &balance); err != nil {
			continue
		}
		history = append(history, balancePoint{
			Date:    date.Format("2006-01-02"),
			Balance: moneyfmt.FormatAmount(balance),
		})
	}
	return history, rows.Err()
}
