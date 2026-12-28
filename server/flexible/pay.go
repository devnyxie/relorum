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

// renamedPayShare: an unlinked credit from further before a due date is
// its pay only this close to the typical.
const renamedPayShare = 0.25

// ClaimPay marks which credits are each income's pay. First the recurring
// payments the user confirmed as it, when at least payShare of its typical
// pay. Then, for each due date none of those paid, one other credit can
// stand in for it - banks rename payers, so the same salary lands in new
// series; an income with no payments linked (set up by hand, or on manual
// accounts) is paid only this way. A credit stands in when it came within
// payMatchDays of the date and is at least payShare of the typical, or
// earlier still (pay sent early) within renamedPayShare of it. Credits go
// to the due dates they fit best, by amount, then by date, so two incomes
// paid on the same day each keep their own.
func ClaimPay(txns []Txn, income []Income) {
	if len(txns) == 0 {
		return
	}
	first, last := txns[0].Date, txns[0].Date
	for _, t := range txns {
		first, last = minTime(first, t.Date), maxTime(last, t.Date)
	}
	// Another income's own payments are never stand-ins.
	taken := map[string]bool{}
	for _, inc := range income {
		for _, s := range inc.Series {
			taken[s] = true
		}
	}
	typical := map[string]float64{}
	for _, inc := range income {
		linked := seriesSet(inc.Series)
		var got []float64
		for _, t := range txns {
			if t.couldBePay() && linked[t.Series] {
				got = append(got, t.Amount)
			}
		}
		if len(got) == 0 {
			continue
		}
		typical[inc.ID] = median(got[max(0, len(got)-6):])
		for i := range txns {
			if t := &txns[i]; t.Income == "" && t.Bill == "" && linked[t.Series] && t.couldBePay() && t.Amount >= payShare*typical[inc.ID] {
				t.Income = inc.ID
			}
		}
	}
	reserved := map[int]bool{}
	for _, inc := range income {
		if len(inc.Series) == 0 {
			if got := biggestNearDues(txns, taken, reserved, inc, income, first, last); len(got) > 0 {
				typical[inc.ID] = median(got[max(0, len(got)-6):])
			}
		}
	}

	type fit struct {
		txn, slot      int
		amount, offset float64
	}
	type slot struct{ inc string }
	var slots []slot
	var fits []fit
	for _, inc := range income {
		typ, ok := typical[inc.ID]
		if !ok {
			continue
		}
		linked := seriesSet(inc.Series)
		early, late := payWindow(inc.Schedule)
		// From a period before the first credit, so the oldest pay has its
		// own date to be nearest to.
		dues := inc.Schedule.Dates(first.AddDate(0, 0, -late-31), last.AddDate(0, 0, early))
		for n, due := range dues {
			from, to := due.AddDate(0, 0, -early), due.AddDate(0, 0, late)
			var cands []fit
			paid := false
			for i, t := range txns {
				if t.Date.Before(from) || t.Date.After(to) {
					continue
				}
				// The windows overlap: linked pay settles the date nearest it.
				if t.Income == inc.ID && (linked[t.Series] || t.PayAnswer == AnsweredPay) {
					if j, _ := nearest(dues, DateOf(t.Date), 366); j == n {
						paid = true
						break
					}
					continue
				}
				if t.Income != "" || t.Bill != "" || !t.couldBePay() || taken[t.Series] {
					continue
				}
				off := due.Sub(DateOf(t.Date)).Hours() / 24
				amount := math.Abs(t.Amount/typ - 1)
				near := math.Abs(off) <= payMatchDays && t.Amount >= payShare*typ
				renamed := off > payMatchDays && amount <= renamedPayShare
				if near || renamed {
					cands = append(cands, fit{txn: i, slot: len(slots), amount: amount, offset: math.Abs(off)})
				}
			}
			if !paid && len(cands) > 0 {
				fits = append(fits, cands...)
				slots = append(slots, slot{inc.ID})
			}
		}
	}
	slices.SortStableFunc(fits, func(a, b fit) int {
		if c := cmpFloat(a.amount, b.amount); c != 0 {
			return c
		}
		return cmpFloat(a.offset, b.offset)
	})
	filled := make([]bool, len(slots))
	for _, f := range fits {
		if !filled[f.slot] && txns[f.txn].Income == "" {
			txns[f.txn].Income = slots[f.slot].inc
			filled[f.slot] = true
		}
	}
}

func seriesSet(ids []string) map[string]bool {
	out := map[string]bool{}
	for _, s := range ids {
		out[s] = true
	}
	return out
}

func cmpFloat(a, b float64) int {
	switch {
	case a < b:
		return -1
	case a > b:
		return 1
	}
	return 0
}

// biggestNearDues is the biggest credit within payMatchDays of each of
// inc's due dates, oldest first, leaving out pay already claimed, credits
// nearer another income's date and those reserved for an unlinked income
// listed before it: an unlinked income's pay, as best the dates tell.
// Reserves what it picks.
func biggestNearDues(txns []Txn, taken map[string]bool, reserved map[int]bool, inc Income, all []Income, first, last time.Time) []float64 {
	if inc.Schedule.Kind == Irregular {
		return nil
	}
	from, to := first.AddDate(0, 0, -payMatchDays), last.AddDate(0, 0, payMatchDays)
	others := map[string][]time.Time{}
	for _, o := range all {
		if o.ID != inc.ID {
			others[o.ID] = o.Schedule.Dates(from, to)
		}
	}
	var out []float64
	for _, due := range inc.Schedule.Dates(from, to) {
		best, pick := 0.0, -1
		for i, t := range txns {
			gap := math.Abs(t.Date.Sub(due).Hours() / 24)
			if !t.couldBePay() || t.Amount <= best || reserved[i] || t.Income != "" || t.Bill != "" || taken[t.Series] || gap > payMatchDays {
				continue
			}
			nearer := false
			for _, dues := range others {
				if i, ok := nearest(dues, t.Date, payMatchDays); ok && math.Abs(t.Date.Sub(dues[i]).Hours()/24) < gap {
					nearer = true
				}
			}
			if !nearer {
				best, pick = t.Amount, i
			}
		}
		if pick >= 0 {
			reserved[pick] = true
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
	to := paid[len(paid)-1]
	candidates := append(monthlyCandidates(),
		Schedule{Kind: EveryDays, Every: 14, Anchor: to}, Schedule{Kind: EveryDays, Every: 7, Anchor: to})
	best, hits := bestFit(candidates, paid)
	return best, hits >= max(2, len(paid)-1)
}

// monthlyCandidates, simplest to read first: a tie keeps the earlier
// candidate, so the last working day beats "the 31st, Friday before" (the
// same dates).
func monthlyCandidates() []Schedule {
	out := []Schedule{{Kind: LastWorkingDay}}
	for _, rule := range []WeekendRule{WeekendStays, WeekendBefore, WeekendAfter} {
		for day := 1; day <= 31; day++ {
			out = append(out, Schedule{Kind: Monthly, Day: day, Weekend: rule})
		}
	}
	return out
}

// bestFit is the candidate with a due date on the most of paid (sorted).
// Every due date in the span must have been paid, or a fortnightly
// schedule would explain monthly pay too.
func bestFit(candidates []Schedule, paid []time.Time) (Schedule, int) {
	from, to := paid[0], paid[len(paid)-1]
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
		if n > hits && len(due) <= len(paid)+1 {
			best, hits = s, n
		}
	}
	return best, hits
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
