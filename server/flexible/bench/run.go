package bench

import (
	"math"
	"time"

	"github.com/devnyxie/relorum/flexible"
)

const (
	// HorizonDays caps the real answer when no income comes sooner.
	HorizonDays = 45
	// ColdStartDays after the first transaction count as cold start: the
	// estimator has little history, so it's scored on its own.
	ColdStartDays = 60
	// oneOffShare: a single everyday payment this big, as a share of a
	// month's everyday spending, couldn't have been seen coming.
	oneOffShare = 0.4
	// payMatchDays: pay this close to a due date in the setup is on time
	// enough to have been expected.
	payMatchDays = 5
)

// Day is one day of a run.
type Day struct {
	Date    time.Time
	Balance float64
	Low     float64 // the estimator's answer
	OK      bool    // it gave one
	Truth   float64 // the lowest the balance really went before money came in
	Scored  bool    // the truth is complete: the history reaches the next income
	Cold    bool
	// Quiet: no income and no new bill landed, so a move in Low beyond
	// what the balance did has no cause.
	Quiet bool
	// Scheduled is what recurring payments took today, tracked or not
	// (≤ 0). They were due, so paying them shouldn't move Low.
	Scheduled float64
	// Surprise: before the real low came something nothing could foresee -
	// a bill's first payment, a big one-off, or pay that didn't come when
	// the setup said. Over-promising on such a day isn't the estimator's
	// fault, so it's counted apart.
	Surprise bool
}

func (d Day) Err() float64 { return d.Low - d.Truth }

type Result struct {
	Scenario   string
	MonthSpend float64
	Cushion    float64
	Days       []Day
}

// Run asks est about every day of s, from the day after its first
// transaction, using only what had been booked by then.
func Run(est flexible.Estimator, s Scenario) Result {
	r := Result{Scenario: s.Name, MonthSpend: s.MonthSpend(), Cushion: s.Cushion()}
	if len(s.Txns) == 0 {
		return r
	}
	tl := newTimeline(s, r.MonthSpend)
	for i := 1; i < len(tl.eod); i++ {
		day := tl.date(i)
		low, ok := est(s.known(day))
		truth, end, scored := tl.realLow(i)
		r.Days = append(r.Days, Day{
			Date:      day,
			Balance:   tl.eod[i],
			Low:       low,
			OK:        ok,
			Truth:     truth,
			Scored:    scored,
			Cold:      i < ColdStartDays,
			Quiet:     !tl.event[i],
			Scheduled: tl.scheduled[i],
			Surprise:  tl.surpriseIn(i+1, end),
		})
	}
	return r
}

// timeline is the scenario as one entry per calendar day from its first
// transaction to its last.
type timeline struct {
	first     time.Time
	eod       []float64
	pay       []bool // the main income arrived
	event     []bool // income or a bill's first payment landed
	scheduled []float64
	surprise  []bool
}

func newTimeline(s Scenario, monthSpend float64) timeline {
	first, last := s.Txns[0].Date, s.Txns[len(s.Txns)-1].Date
	n := int(last.Sub(first).Hours()/24) + 1
	tl := timeline{first: first, eod: make([]float64, n), pay: make([]bool, n), event: make([]bool, n), scheduled: make([]float64, n), surprise: make([]bool, n)}
	main := s.MainIncome()
	billSeen := map[string]bool{}
	var received []time.Time
	bal, j := s.Open, 0
	for i := range n {
		for ; j < len(s.Txns) && !s.Txns[j].Date.After(tl.date(i)); j++ {
			t := s.Txns[j]
			bal += t.Amount
			tl.pay[i] = tl.pay[i] || t.Income == main
			tl.event[i] = tl.event[i] || t.Income != ""
			switch {
			case t.Bill != "" && !billSeen[t.Bill]:
				billSeen[t.Bill] = true
				tl.surprise[i], tl.event[i] = true, true
			case t.Bill != "":
				tl.scheduled[i] += t.Amount
			case t.OneOff, t.everyday() && -t.Amount > oneOffShare*monthSpend:
				tl.surprise[i] = true
			case t.Income == main:
				received = append(received, t.Date)
			}
		}
		tl.eod[i] = bal
	}
	tl.markMissedPay(s, main, received)
	return tl
}

// markMissedPay flags the setup's due dates for the main income that no
// pay came near.
func (tl timeline) markMissedPay(s Scenario, main string, received []time.Time) {
	for _, inc := range s.Setup.Income {
		if inc.ID != main {
			continue
		}
		for _, due := range inc.Schedule.Dates(tl.first, tl.date(len(tl.eod)-1)) {
			met := false
			for _, r := range received {
				met = met || math.Abs(r.Sub(due).Hours()/24) <= payMatchDays
			}
			if i := int(due.Sub(tl.first).Hours() / 24); !met && i >= 0 && i < len(tl.surprise) {
				tl.surprise[i] = true
			}
		}
	}
}

func (tl timeline) date(i int) time.Time { return tl.first.AddDate(0, 0, i) }

// realLow is the lowest end-of-day balance from day i up to (not
// including) the next day the main income arrived, or over HorizonDays
// when none came sooner, and the last day it covers. Not scored when the
// history ends first. A smaller income is just money in along the way: it
// doesn't end the stretch the balance has to last.
func (tl timeline) realLow(i int) (float64, int, bool) {
	low := math.Inf(1)
	for j := i; j < len(tl.eod); j++ {
		if j > i && tl.pay[j] {
			return low, j - 1, true
		}
		low = math.Min(low, tl.eod[j])
		if j-i >= HorizonDays {
			return low, j, true
		}
	}
	return low, len(tl.eod) - 1, false
}

func (tl timeline) surpriseIn(from, to int) bool {
	for i := from; i <= to && i < len(tl.surprise); i++ {
		if tl.surprise[i] {
			return true
		}
	}
	return false
}
