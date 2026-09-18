package expenses

import "time"

// lumpSumCategories are recurring bills that land roughly once a month on
// a specific day, rather than being spread evenly across it (a loan
// installment, a subscription or utility bill) - once one has fired this
// month, projecting another slice of it for the remaining days would
// double-count a bill that's already been paid. Deliberately NOT
// merchants.RecurringEligible: that answers a different question ("is
// this worth suggesting as a tracked recurring payment" - it excludes
// Debt & Loans since a loan is already known, and includes Entertainment/
// Health/Services as subscription-discovery candidates), almost the
// opposite split needed here.
//
// Known limitation, accepted for now: this is a category-level check, not
// a per-bill one. Two unrelated bills sharing "Bills & Subscriptions"
// (e.g. Netflix and the electricity bill) can't be told apart - once
// either one fires, the whole category reads as "settled" for the month,
// even if the other is still coming. Fixing that precisely means per-bill
// tracking against payment_series, a materially bigger change; revisit
// only if this coarseness proves inaccurate in practice.
var lumpSumCategories = map[string]bool{
	"Debt & Loans":          true,
	"Bills & Subscriptions": true,
}

// safeToSpendProjection projects the money still likely to leave the
// account before month-end, then subtracts it (and any savings reserve)
// from the current balance. currentBalance already reflects spend-to-date,
// so the projection only needs to cover what's still ahead - split into
// two genuinely different shapes rather than one flat prorated number:
//
//   - Lump-sum bills (unfiredLumpSumTotal - the sum of each lump-sum
//     category's typical monthly cost, but ONLY for categories that
//     haven't had a transaction yet this month) are added in full,
//     un-prorated: a loan installment or a subscription charge lands on
//     one day, not spread across the month, so once it's due it either
//     has already happened (0 more expected) or is still coming in full.
//   - Everything else (discretionaryMedianMonthly) genuinely is closer to
//     an even daily rate, so it's the only part pro-rated by days
//     remaining.
func safeToSpendProjection(currentBalance, discretionaryMedianMonthly, unfiredLumpSumTotal, savingsReserve float64, daysElapsed, daysInMonth int) (safeToSpend, expectedRemainingSpend float64) {
	daysRemaining := daysInMonth - daysElapsed
	if daysRemaining < 0 {
		daysRemaining = 0
	}
	discretionaryDaily := discretionaryMedianMonthly / float64(daysInMonth)
	expectedRemainingSpend = discretionaryDaily*float64(daysRemaining) + unfiredLumpSumTotal
	safeToSpend = currentBalance - expectedRemainingSpend - savingsReserve
	return safeToSpend, expectedRemainingSpend
}

// projectSpend computes safeToSpendProjection's two inputs from a ledger:
// the discretionary median (every category except lumpSumCategories) and
// the total still expected from lump-sum categories that haven't fired
// yet this month (firedThisMonth - typically derived from the same
// byCategory(monthStart, monthEnd) call the response's ByCategory field
// already uses, not a new query). Also returns avgMonthlySpend - the
// typical TOTAL monthly cost across every category, lump-sum or not,
// surfaced in the API/tooltip as "what a normal month costs you,"
// deliberately independent of whether this month's bills have already
// landed (that's what expectedRemainingSpend is for).
func (l spendLedger) projectSpend(avgWindowStart, monthStart time.Time, firedThisMonth map[string]bool) (discretionaryMedian, avgMonthlySpend, unfiredLumpSumTotal float64, avgWindowMonths int) {
	discretionaryMedian, avgWindowMonths = l.medianMonthlyTotals(avgWindowStart, monthStart, func(tx spendTx) bool {
		return tx.isEligibleSpend() && !lumpSumCategories[tx.category]
	})
	avgMonthlySpend = discretionaryMedian
	for category := range lumpSumCategories {
		categoryMedian, _ := l.medianMonthlyCategorySpend(category, avgWindowStart, monthStart)
		avgMonthlySpend += categoryMedian
		if !firedThisMonth[category] {
			unfiredLumpSumTotal += categoryMedian
		}
	}
	return discretionaryMedian, avgMonthlySpend, unfiredLumpSumTotal, avgWindowMonths
}
