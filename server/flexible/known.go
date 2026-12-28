// Package flexible answers "how low will the balance go before money next
// comes in": the figure behind the Flexible widget. Every way of working it
// out is an Estimator over Known, so each can be scored on the same footing
// (see flexible/bench).
package flexible

import (
	"time"

	"github.com/devnyxie/relorum/wallet"
)

// Txn is one booked movement of money. Income and Bill say what it is when
// that's known - the user's setup names their income, tracked bills name
// themselves; both empty is everyday spending. Series is the recurring
// payment the bank data grouped it into, if any (see ClaimPay).
type Txn struct {
	// ID is the transaction's, when it has one: what a question about it
	// names.
	ID     string
	Date   time.Time
	Amount float64 // signed: + in, − out
	Income string
	Bill   string
	Series string
	// Wish: bought for a wish. Spending what Flexible showed isn't a habit
	// to plan for, so it stays out of the everyday rate.
	Wish bool
	// Move: money moved rather than spent (see settle).
	Move wallet.Kind
	// PayAnswer: what the user said this income credit was.
	PayAnswer PayAnswer
	// Payee is who the money went to or came from, when known.
	Payee string
	// Refunded is how much of it (positive) a linked refund cancels: of a
	// purchase, what was paid back; of money in, what went to paying one back.
	Refunded float64
}

// spent is Amount without what was refunded.
func (t Txn) spent() float64 {
	if t.Amount < 0 {
		return t.Amount + t.Refunded
	}
	return t.Amount - t.Refunded
}

// couldBePay: money in that isn't a refund.
func (t Txn) couldBePay() bool {
	return t.Amount > 0 && t.Refunded == 0
}

// Known is everything the app knows at the end of Today.
type Known struct {
	Today   time.Time
	Balance float64
	Txns    []Txn // booked through Today, oldest first
	Setup   Setup
}

// AsOf is k as it stood at the end of day: later transactions undone.
func (k Known) AsOf(day time.Time) Known {
	day = DateOf(day)
	out := Known{Today: day, Balance: k.Balance, Setup: k.Setup}
	for _, t := range k.Txns {
		if t.Date.After(day) {
			out.Balance -= t.Amount
			continue
		}
		out.Txns = append(out.Txns, t)
	}
	return out
}

// Setup is what the user told us.
type Setup struct {
	Income []Income
	// Bills are the bills the user tracks; a bill charged without an entry
	// here is read from its charges alone.
	Bills []BillSetup
}

// Income is one source of money in and when it's due. Series are the
// recurring payments the user confirmed as this income.
type Income struct {
	ID       string
	Name     string
	Schedule Schedule
	Series   []string
}

// BillSetup is what the user said about a tracked bill.
type BillSetup struct {
	ID string
	// IntervalDays is how often it repeats, as the user set it; 0 unknown.
	IntervalDays int
	// Out, when set, is the stretch nothing of it is due: a cancellation, a
	// last payment, a pause.
	Out *Out
}

// Out is from From (the zero time: from any day) until Until (zero: for
// good). Until is when it's due again.
type Out struct {
	From, Until time.Time
}

// Estimator is one way of working out the projected low; false when it
// can't answer yet.
type Estimator func(Known) (low float64, ok bool)
