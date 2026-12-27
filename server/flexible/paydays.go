package flexible

import (
	"slices"
	"time"
)

const (
	// earlyPayDays: monthly pay can come this early (January's sent before
	// Christmas) and still be the next due date's. Taking such pay as extra
	// would count on pay that already came.
	earlyPayDays = 25
	// lateMonthlyDays: monthly pay this overdue still pays its date.
	lateMonthlyDays = 11
	// movedPayShare: pay this close to the typical counts towards a moved
	// payday.
	movedPayShare = 0.75
	// lateMemoryDays: pay late within this long ago says the next may be
	// as late.
	lateMemoryDays = 100
	// minMovedPays off the setup's dates the same way say payday moved.
	minMovedPays = 3
	// movedDays: two pays this far from the setup's dates are no holiday
	// run.
	movedDays = 10
)

// PayAnswer is what the user said about a credit their income sent.
type PayAnswer int8

const (
	Unanswered PayAnswer = iota
	AnsweredPay
	AnsweredExtra
)

// payWindow is how early and how late pay can come and still be its due
// date's. Monthly windows overlap: pay settles the earliest unpaid date it
// fits.
func payWindow(s Schedule) (early, late int) {
	if s.Kind == EveryDays {
		late = min(payMatchDays, s.Every/2)
		return max(0, s.Every-late-1), late
	}
	return earlyPayDays, lateMonthlyDays
}

// payState is how an income's pay stands against its due dates.
type payState struct {
	arrivals []time.Time
	// early: the latest pay, taken as an upcoming date's pay that came
	// early. It may instead be extra (a 13th salary, a bonus): only the user
	// can tell, and until they do the card assumes the cautious reading.
	early *EarlyPay
	// moved: recent pay keeps missing the setup's dates the same way.
	moved *Schedule
}

// EarlyPay is pay counted as Due's, though it came before it.
type EarlyPay struct {
	Income string
	Txn    string
	Date   time.Time
	Amount float64
	Due    time.Time
}

// payStateOf matches each pay to the earliest due date still unpaid that
// it fits: no more than early days before it or late days after. Pay that
// fits none is extra. Pay that comes early is always taken as the next
// date's - wrongly, if it was extra, which only defers money the card then
// doesn't count on. Taking it as extra when it wasn't would count on pay
// that already came.
func payStateOf(inc Income, k Known, end time.Time) payState {
	if inc.Schedule.Kind == Irregular {
		return payState{}
	}
	got := incomeTxns(inc.ID, k)
	typical := typicalPay(got)
	st := matchPay(inc.Schedule, got, typical, k.Today, end)
	moved, run, ok := movedSchedule(inc.Schedule, got, typical)
	if !ok {
		return st
	}
	// Two pays a few days early could still be two holiday runs: whichever
	// reading expects the next later. Three, or two far off, settle it.
	alt := matchPay(moved, run, typical, k.Today, end)
	if len(run) >= minMovedPays || farOff(inc.Schedule, run) || later(alt.arrivals, st.arrivals) {
		st = alt
	}
	st.moved = &moved
	return st
}

// farOff: every pay at least movedDays from the setup's nearest date.
func farOff(s Schedule, run []Txn) bool {
	dues := s.Dates(DateOf(run[0].Date).AddDate(0, 0, -40), DateOf(run[len(run)-1].Date).AddDate(0, 0, 40))
	for _, t := range run {
		if _, near := nearest(dues, DateOf(t.Date), movedDays-1); near {
			return false
		}
	}
	return true
}

// later: a's first arrival is after b's, none counting as never.
func later(a, b []time.Time) bool {
	switch {
	case len(a) == 0:
		return true
	case len(b) == 0:
		return false
	}
	return a[0].After(b[0])
}

func matchPay(sch Schedule, got []Txn, typical float64, today, end time.Time) payState {
	var st payState
	today = DateOf(today)
	early, lateDays := payWindow(sch)
	recent := today.AddDate(0, 0, -lateMemoryDays)
	from := recent
	if len(got) > 0 {
		from = minTime(from, DateOf(got[0].Date).AddDate(0, 0, -40))
	}
	dues := sch.Dates(from, end)
	paid := make([]bool, len(dues))
	late := 0
	var last *Txn
	lastDue := -1
	for n, t := range got {
		if t.PayAnswer == AnsweredExtra {
			continue
		}
		d := DateOf(t.Date)
		i := slices.IndexFunc(dues, func(due time.Time) bool { return !due.Before(d.AddDate(0, 0, -lateDays)) })
		for i >= 0 && i < len(dues) && paid[i] {
			i++
		}
		if i < 0 || i == len(dues) {
			continue
		}
		before := daysBetween(d, dues[i])
		// Early pay down to payShare of the typical is still pay (cut by
		// unpaid leave, say): taking it as a bonus would count on it twice.
		if before > early || (before > payMatchDays && t.Amount < payShare*typical && t.PayAnswer != AnsweredPay) {
			continue
		}
		paid[i] = true
		last, lastDue = &got[n], i
		if n >= len(got)-6 && d.After(recent) {
			late = max(late, -before)
		}
	}
	if last != nil && dues[lastDue].After(today) && daysBetween(DateOf(last.Date), dues[lastDue]) > payMatchDays && last.PayAnswer == Unanswered {
		st.early = &EarlyPay{Income: last.Income, Txn: last.ID, Date: DateOf(last.Date), Amount: last.Amount, Due: dues[lastDue]}
	}
	// Pay this late may mean payday moved later: the next isn't expected
	// sooner than a period after it.
	var floor time.Time
	if last != nil && daysBetween(dues[lastDue], DateOf(last.Date)) > payMatchDays {
		floor = periodAfter(sch, DateOf(last.Date))
	}
	for i, due := range dues {
		expected := due.AddDate(0, 0, late)
		if expected.Before(floor) {
			expected = floor
		}
		switch {
		case paid[i]:
		case expected.After(today):
			if expected.Before(end) && (len(st.arrivals) == 0 || expected.After(st.arrivals[len(st.arrivals)-1])) {
				st.arrivals = append(st.arrivals, expected)
			}
		case daysBetween(expected, today) <= latePayDays:
			if len(st.arrivals) == 0 {
				st.arrivals = append(st.arrivals, today.AddDate(0, 0, 1))
			}
		}
	}
	return st
}

// movedSchedule: when the last two or more salary-sized pays, a cycle or
// more apart, all missed the setup's dates and fit one date of the same
// kind, payday has moved. That schedule and those pays describe the income
// until the user updates the setup.
func movedSchedule(s Schedule, got []Txn, typical float64) (Schedule, []Txn, bool) {
	var pay []Txn
	for _, t := range got {
		if t.Amount >= movedPayShare*typical && t.PayAnswer != AnsweredExtra {
			pay = append(pay, t)
		}
	}
	if len(pay) < 2 {
		return Schedule{}, nil, false
	}
	dues := s.Dates(DateOf(pay[0].Date).AddDate(0, 0, -40), DateOf(pay[len(pay)-1].Date).AddDate(0, 0, 40))
	run := len(pay)
	for run > 0 {
		if _, near := nearest(dues, DateOf(pay[run-1].Date), payMatchDays); near {
			break
		}
		run--
	}
	off := pay[run:]
	if len(off) < 2 {
		return Schedule{}, nil, false
	}
	cycle := 25
	if s.Kind == EveryDays {
		cycle = s.Every * 3 / 4
	}
	dates := make([]time.Time, len(off))
	for i, t := range off {
		dates[i] = DateOf(t.Date)
		if i > 0 && daysBetween(dates[i-1], dates[i]) < cycle {
			return Schedule{}, nil, false
		}
	}
	var candidates []Schedule
	if s.Kind == EveryDays {
		candidates = []Schedule{{Kind: EveryDays, Every: s.Every, Anchor: dates[len(dates)-1]}}
	} else {
		candidates = monthlyCandidates()
	}
	moved, hits := bestFit(candidates, dates)
	if hits < len(dates) {
		return Schedule{}, nil, false
	}
	return moved, off, true
}

func periodAfter(s Schedule, d time.Time) time.Time {
	if s.Kind == EveryDays {
		return d.AddDate(0, 0, s.Every)
	}
	return d.AddDate(0, 1, 0)
}

func incomeTxns(id string, k Known) []Txn {
	var out []Txn
	for _, t := range k.Txns {
		if t.Income == id {
			out = append(out, t)
		}
	}
	return out
}

func typicalPay(got []Txn) float64 {
	var amounts []float64
	for _, t := range got {
		if t.PayAnswer != AnsweredExtra {
			amounts = append(amounts, t.Amount)
		}
	}
	if len(amounts) == 0 {
		return 0
	}
	return median(amounts[max(0, len(amounts)-6):])
}

func daysBetween(a, b time.Time) int {
	return int(b.Sub(a).Hours() / 24)
}
