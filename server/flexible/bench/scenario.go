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
	Open  float64        // balance before the first transaction
	Txns  []flexible.Txn // the whole history, oldest first
	Setup flexible.Setup
}

// MonthSpend is a typical month's money out, the yardstick that keeps
// thresholds comparable across accounts of different sizes.
func (s Scenario) MonthSpend() float64 {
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
	return out / days * 30.4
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
		k.Txns = append(k.Txns, t)
		k.Balance += t.Amount
	}
	return k
}
