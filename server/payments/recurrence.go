package payments

import (
	"database/sql"
	"math"
	"sort"
	"time"

	"github.com/google/uuid"
)

// The one definition of a recurring bill: the suggestion feed promotes on
// it and the add-item payee list offers bills by it, so whatever the feed
// suggests is a bill the add flow can open.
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

// promotionEligible decides whether a series may leave 'pending' and
// become a suggestion: it charges like a bill, and its category still
// leaves something to ask (see merchants.RecurringEligible).
func promotionEligible(charges []chargePoint, categoryEligible bool) bool {
	if !categoryEligible {
		return false
	}
	_, ok := classifyRecurrence(charges)
	return ok
}

type queryer interface {
	Query(query string, args ...any) (*sql.Rows, error)
}

func seriesCharges(q queryer, seriesID uuid.UUID) ([]chargePoint, error) {
	rows, err := q.Query(
		`SELECT booking_date, abs(amount) FROM bank_transactions
		 WHERE series_id = $1 AND booking_date IS NOT NULL`,
		seriesID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []chargePoint
	for rows.Next() {
		var c chargePoint
		if err := rows.Scan(&c.date, &c.amount); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}
