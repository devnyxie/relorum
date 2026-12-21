// Package wallet treats all of the user's money as one wallet: money moved
// to a friend, into cash or into savings isn't spent until it fails to come
// back. Flexible's everyday rate and the spending charts both read what
// Settle leaves, so they agree on what was spent.
package wallet

import (
	"cmp"
	"math"
	"slices"
	"time"

	"github.com/devnyxie/relorum/recurrence"
)

// Kind is whether a transaction moves money rather than spends it.
type Kind uint8

const (
	NotMoved Kind = iota
	// Transfer: to or from a person or another account.
	Transfer
	// Cash: into or out of cash - an ATM, a deposit, a stated cash balance
	// that changed.
	Cash
)

// KindOf is the Kind of a transaction in category.
func KindOf(category string) Kind {
	switch category {
	case "Transfer", "Debt & Loans":
		return Transfer
	case "Cash":
		return Cash
	}
	return NotMoved
}

// ReachDays: money that comes back cancels money that went out at most this
// many days apart, before or after.
const ReachDays = 56

// A Move is a transaction that moved money: Amount is signed, negative out.
type Move struct {
	Date   time.Time
	Amount float64
	// Payee is who it went to or came from, when known.
	Payee string
	// Series groups a payer's payments, when the bank's data does.
	Series string
	// Bill: a tracked bill owns it.
	Bill bool
}

// Settle is what each move still counts as: money out, what's left of it
// after the money that came back cancelled it (≤ 0); money in, nothing,
// unless a regular payer sent it - a flatmate's share, a side job - which
// is income and stays whole. Each amount back cancels money out to the
// same payee first, then the nearest in time, whatever the amounts, the
// number of payments or their order: 1,000 lent and 5 × 200 back leaves
// nothing, 1,000 lent and 200 back leaves 800. A bill - tracked, or paid on
// a beat like a loan's instalments - is never cancelled: it's paid, not
// lent.
func Settle(moves []Move) []float64 {
	regular := regularSeries(moves)
	left := make([]float64, len(moves))
	var back []int
	for i, m := range moves {
		switch {
		case m.Amount < 0 || regular[m.Series]:
			left[i] = m.Amount
		default:
			back = append(back, i)
		}
	}
	slices.SortStableFunc(back, func(a, b int) int { return moves[a].Date.Compare(moves[b].Date) })
	for _, i := range back {
		in := moves[i]
		for amount := in.Amount; amount > 0; {
			j := nearestOut(moves, left, in, regular)
			if j < 0 {
				break
			}
			c := min(amount, -left[j])
			left[j] += c
			amount -= c
		}
	}
	return left
}

// nearestOut is the money out, not a bill, that in cancels next: within
// reach, the same payee's first, then the nearest in time, then the
// earlier. -1 if none.
func nearestOut(moves []Move, left []float64, in Move, bills map[string]bool) int {
	best := -1
	key := func(j int) (int, float64, int64) {
		same := 1
		if in.Payee != "" && moves[j].Payee == in.Payee {
			same = 0
		}
		gap := moves[j].Date.Sub(in.Date).Hours() / 24
		return same, math.Abs(gap), moves[j].Date.Unix()
	}
	for j, m := range moves {
		if left[j] >= 0 || m.Amount >= 0 || m.Bill || bills[m.Series] || math.Abs(m.Date.Sub(in.Date).Hours()/24) > ReachDays {
			continue
		}
		if best < 0 {
			best = j
			continue
		}
		s1, g1, d1 := key(j)
		s2, g2, d2 := key(best)
		if cmp.Or(cmp.Compare(s1, s2), cmp.Compare(g1, g2), cmp.Compare(d1, d2)) < 0 {
			best = j
		}
	}
	return best
}

// regularSeries are the series that move money like a bill does
// (recurrence.Classify): on a beat, at a steady amount. Money out on a beat
// is a bill. Money in on a beat is income, unless the user paid its sender:
// then it's being paid back.
func regularSeries(moves []Move) map[string]bool {
	paid := map[string]bool{}
	for _, m := range moves {
		if m.Amount < 0 && m.Payee != "" {
			paid[m.Payee] = true
		}
	}
	charges := map[string][]recurrence.Charge{}
	for _, m := range moves {
		if m.Series != "" && (m.Amount < 0 || !paid[m.Payee]) {
			charges[m.Series] = append(charges[m.Series], recurrence.Charge{Date: m.Date, Amount: math.Abs(m.Amount)})
		}
	}
	out := map[string]bool{}
	for series, c := range charges {
		if _, ok := recurrence.Classify(c); ok {
			out[series] = true
		}
	}
	return out
}
