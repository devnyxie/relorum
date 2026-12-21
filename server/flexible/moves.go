package flexible

import "github.com/devnyxie/relorum/wallet"

// bigMoveShare: a transfer out that didn't come back, at least this share
// of a month's everyday spending, was a decision - a loan to a friend, a
// gift, a move to savings - and not a habit to plan for.
const bigMoveShare = 0.10

// settle is what the money moved over the rate window still counts as
// everyday spending: what wallet.Settle leaves of it, except a big
// transfer, which is out of the rate for good - it's what Flexible is
// there to pay for. Money into cash that doesn't come back was spent in
// cash, so it always counts.
func settle(moved []Txn, monthlySpend float64) []Txn {
	moves := make([]wallet.Move, len(moved))
	for i, t := range moved {
		moves[i] = wallet.Move{Date: t.Date, Amount: t.Amount, Payee: t.Payee, Series: t.Series}
	}
	big := bigMoveShare * monthlySpend
	var counts []Txn
	for i, left := range wallet.Settle(moves) {
		t := moved[i]
		if left == 0 || (left < 0 && t.Move == wallet.Transfer && -left >= big) {
			continue
		}
		t.Amount = left
		counts = append(counts, t)
	}
	return counts
}
