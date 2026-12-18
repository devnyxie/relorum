package flexible

import (
	"math"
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
// at least payShare of the income's typical pay. An income with no
// payments linked (set up by hand, or on manual accounts) takes its
// typical pay from the biggest credit around each due date. Biggest income
// first, so a small one never claims the salary.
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
	// Another income's own payments are never an unlinked income's pay.
	taken := map[string]bool{}
	for _, inc := range income {
		for _, s := range inc.Series {
			taken[s] = true
		}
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
		if len(inc.Series) == 0 {
			got = biggestNearDues(txns, taken, inc.Schedule, first, last)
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
		case len(a.linked) > 0 && len(b.linked) == 0:
			return -1
		case len(a.linked) == 0 && len(b.linked) > 0:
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

// biggestNearDues is the biggest credit within payMatchDays of each due
// date, oldest first: an unlinked income's pay, as best the dates tell.
func biggestNearDues(txns []Txn, taken map[string]bool, sch Schedule, first, last time.Time) []float64 {
	if sch.Kind == Irregular {
		return nil
	}
	var out []float64
	for _, due := range sch.Dates(first.AddDate(0, 0, -payMatchDays), last.AddDate(0, 0, payMatchDays)) {
		best := 0.0
		for _, t := range txns {
			if t.Amount > best && t.Bill == "" && !taken[t.Series] && math.Abs(t.Date.Sub(due).Hours()/24) <= payMatchDays {
				best = t.Amount
			}
		}
		if best > 0 {
			out = append(out, best)
		}
	}
	return out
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
