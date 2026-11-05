package flexible

import (
	"slices"
	"time"
)

// payShare: money in this big, against an income's typical pay, can be
// that pay. Below it, a credit from the same payer is something else (an
// expense refund from the employer, say).
const payShare = 0.5

// ClaimPay marks which credits are each income's pay. One is when it came
// as one of the recurring payments the user confirmed, or when it came
// within payMatchDays of a due date without one - banks rename payers, so
// the same salary lands in new series - and in both cases only when it's
// at least payShare of the income's typical pay. Biggest income first, so
// a small one never claims the salary.
func ClaimPay(txns []Txn, income []Income) {
	if len(txns) == 0 {
		return
	}
	first, last := txns[0].Date, txns[0].Date
	for _, t := range txns {
		first, last = minTime(first, t.Date), maxTime(last, t.Date)
	}
	type claim struct {
		inc     Income
		linked  map[string]bool
		typical float64
	}
	var claims []claim
	for _, inc := range income {
		c := claim{inc: inc, linked: map[string]bool{}}
		for _, s := range inc.Series {
			c.linked[s] = true
		}
		var got []float64
		for _, t := range txns {
			if t.Amount > 0 && t.Series != "" && c.linked[t.Series] {
				got = append(got, t.Amount)
			}
		}
		if len(got) == 0 {
			continue
		}
		c.typical = median(got[max(0, len(got)-6):])
		claims = append(claims, c)
	}
	slices.SortStableFunc(claims, func(a, b claim) int {
		switch {
		case a.typical > b.typical:
			return -1
		case a.typical < b.typical:
			return 1
		}
		return 0
	})
	for _, c := range claims {
		dues := c.inc.Schedule.Dates(first.AddDate(0, 0, -payMatchDays), last.AddDate(0, 0, payMatchDays))
		for i := range txns {
			t := &txns[i]
			if t.Income != "" || t.Bill != "" || t.Amount < payShare*c.typical {
				continue
			}
			if _, near := nearest(dues, t.Date, payMatchDays); (t.Series != "" && c.linked[t.Series]) || near {
				t.Income = c.inc.ID
			}
		}
	}
}

// InferSchedule is the simplest schedule that puts a due date on every
// pay date given, or on all but one; false when none fits, which reads as
// pay with no schedule.
func InferSchedule(paid []time.Time) (Schedule, bool) {
	if len(paid) < 2 {
		return Schedule{}, false
	}
	paid = slices.Clone(paid)
	for i := range paid {
		paid[i] = DateOf(paid[i])
	}
	slices.SortFunc(paid, func(a, b time.Time) int { return a.Compare(b) })
	from, to := paid[0], paid[len(paid)-1]

	// Simplest to read first: a tie keeps the earlier candidate, so the
	// last working day beats "the 31st, Friday before" (the same dates).
	candidates := []Schedule{{Kind: LastWorkingDay}}
	for _, rule := range []WeekendRule{WeekendStays, WeekendBefore, WeekendAfter} {
		for day := 1; day <= 31; day++ {
			candidates = append(candidates, Schedule{Kind: Monthly, Day: day, Weekend: rule})
		}
	}
	for _, every := range []int{14, 7} {
		candidates = append(candidates, Schedule{Kind: EveryDays, Every: every, Anchor: to})
	}

	best, hits := Schedule{}, 0
	for _, s := range candidates {
		due := map[time.Time]bool{}
		for _, d := range s.Dates(from, to) {
			due[d] = true
		}
		n := 0
		for _, d := range paid {
			if due[d] {
				n++
			}
		}
		// Every due date in the span must have been paid, or a fortnightly
		// schedule would explain monthly pay too.
		if n > hits && len(due) <= len(paid)+1 {
			best, hits = s, n
		}
	}
	return best, hits >= max(2, len(paid)-1)
}

func minTime(a, b time.Time) time.Time {
	if b.Before(a) {
		return b
	}
	return a
}

func maxTime(a, b time.Time) time.Time {
	if b.After(a) {
		return b
	}
	return a
}
