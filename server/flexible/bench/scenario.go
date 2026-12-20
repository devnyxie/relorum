// Package bench scores Flexible estimators against what really happened.
//
// A Scenario is a whole account history with every income and bill
// labelled, plus the setup its owner would give. Run replays it day by day:
// the estimator sees only what was booked through that day, and its answer
// is checked against the real answer - the lowest the balance went before
// money next came in. Scenarios are synthetic account shapes (catalogue.go)
// and recorded real histories (testdata/private, never committed).
package bench

import (
	"time"

	"github.com/devnyxie/relorum/flexible"
)

type Scenario struct {
	Name  string
	Open  float64 // balance before the first transaction
	Txns  []Entry // the whole history, oldest first
	Setup flexible.Setup
}

// Entry is a transaction as it really was. The app may know less: it sees
// a payment its owner never tracked as an unlabelled charge.
type Entry struct {
	flexible.Txn
	// Untracked: Bill recurs, but the owner never set it up.
	Untracked bool
	// OneOff: money the owner chose to move - a big buy, a transfer to
	// family - that nothing in the history could foresee.
	OneOff bool
}

// seen is the transaction as the app has it.
func (e Entry) seen() flexible.Txn {
	t := e.Txn
	if e.Untracked {
		// The bank still groups its charges.
		if t.Series == "" {
			t.Series = t.Bill
		}
		t.Bill = ""
	}
	return t
}

// everyday: neither income, a recurring payment nor a one-off.
func (e Entry) everyday() bool { return e.Income == "" && e.Bill == "" && !e.OneOff }

// MonthSpend is a typical month's everyday money out: the yardstick that
// keeps thresholds comparable across accounts of different sizes. Rent and
// other recurring payments are left out: they are known in advance, so an
// error is only as big as the money that really is uncertain.
func (s Scenario) MonthSpend() float64 {
	if len(s.Txns) < 2 {
		return 0
	}
	out := 0.0
	for _, t := range s.Txns {
		if t.Amount < 0 && t.everyday() {
			out -= t.Amount
		}
	}
	days := s.Txns[len(s.Txns)-1].Date.Sub(s.Txns[0].Date).Hours()/24 + 1
	return out / days * 30.4
}

// Cushion is what the app keeps back on top of the projected low on
// automatic: 15% of a typical month's money out, bills included
// (expenses.autoCushionShare). An answer above the truth by more than
// this really overdraws whoever spends what Flexible shows.
func (s Scenario) Cushion() float64 {
	if len(s.Txns) < 2 {
		return 0
	}
	out := 0.0
	for _, t := range s.Txns {
		if t.Amount < 0 {
			out -= t.Amount
		}
	}
	days := s.Txns[len(s.Txns)-1].Date.Sub(s.Txns[0].Date).Hours()/24 + 1
	return cushionShare * out / days * 30.4
}

// MainIncome is the income that brings in the most: the payday the
// balance has to last until.
func (s Scenario) MainIncome() string {
	totals := map[string]float64{}
	main := ""
	for _, t := range s.Txns {
		if t.Income == "" {
			continue
		}
		totals[t.Income] += t.Amount
		if main == "" || totals[t.Income] > totals[main] {
			main = t.Income
		}
	}
	return main
}

// known is the scenario as the app saw it at the end of day.
func (s Scenario) known(day time.Time) flexible.Known {
	k := flexible.Known{Today: day, Balance: s.Open, Setup: s.Setup}
	for _, t := range s.Txns {
		if t.Date.After(day) {
			break
		}
		k.Txns = append(k.Txns, t.seen())
		k.Balance += t.Amount
	}
	return k
}
