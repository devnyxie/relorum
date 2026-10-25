package payments

import (
	"math"
	"sort"
	"time"
)

// The one definition of a recurring bill, applied live to a series'
// charges: the payee list offers bills by it and the suggestion feed is
// derived from it (see Suggestions), so the two can't disagree.
const (
	minBillCharges = 2
	minBillGapDays = 7
	// Two charges carry no rhythm of their own, so they need a real gap: a
	// vending machine hit twice in a week isn't a bill.
	minTwoChargeGapDays = 20
	maxBillGapSpread    = 0.2  // coefficient of variation of the gaps
	samePrice           = 0.02 // charges this close count as the same price
	maxPriceChanges     = 1    // a bill may go up (or down) once
)

type chargePoint struct {
	date   time.Time
	amount float64
}

// classifyRecurrence reports the average gap between charges and whether
// they charge like a bill: the same price (it may change once, never on
// just two charges), at least a week apart, on a steady beat.
func classifyRecurrence(charges []chargePoint) (gapDays float64, isBill bool) {
	n := len(charges)
	if n < minBillCharges {
		return 0, false
	}
	sorted := append([]chargePoint(nil), charges...)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i].date.Before(sorted[j].date) })

	changes := 0
	gaps := make([]float64, 0, n-1)
	var sum float64
	for i := 1; i < n; i++ {
		if math.Abs(sorted[i].amount-sorted[i-1].amount) > samePrice*sorted[i-1].amount {
			changes++
		}
		g := sorted[i].date.Sub(sorted[i-1].date).Hours() / 24
		gaps = append(gaps, g)
		sum += g
	}
	mean := sum / float64(len(gaps))
	if changes > maxPriceChanges || (n == 2 && changes > 0) {
		return mean, false
	}
	if mean < minBillGapDays || (n == 2 && mean < minTwoChargeGapDays) {
		return mean, false
	}
	var variance float64
	for _, g := range gaps {
		variance += (g - mean) * (g - mean)
	}
	spread := math.Sqrt(variance/float64(len(gaps))) / mean
	return mean, spread <= maxBillGapSpread
}
