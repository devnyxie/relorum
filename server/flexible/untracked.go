package flexible

import "github.com/devnyxie/relorum/recurrence"

// labelUntrackedBills gives every series that charges like a bill
// (recurrence.Classify) yet no tracked item owns - a loan or rent nobody
// set up - its own bill label, so it's due on its own dates like a tracked
// bill instead of being read as everyday spending. Counted once, on the day
// it's due, it no longer raises the daily rate or its spread. The set says
// which bills were found this way.
func labelUntrackedBills(k Known) (Known, map[string]bool) {
	charges := map[string][]recurrence.Charge{}
	for _, t := range k.Txns {
		if unlabelledCharge(t) {
			charges[t.Series] = append(charges[t.Series], recurrence.Charge{Date: t.Date, Amount: -t.Amount})
		}
	}
	found := map[string]bool{}
	for series, c := range charges {
		if _, ok := recurrence.Classify(c); ok {
			found[series] = true
		}
	}
	if len(found) == 0 {
		return k, found
	}
	txns := make([]Txn, len(k.Txns))
	for i, t := range k.Txns {
		if unlabelledCharge(t) && found[t.Series] {
			t.Bill = t.Series
		}
		txns[i] = t
	}
	k.Txns = txns
	return k, found
}

func unlabelledCharge(t Txn) bool {
	return t.Series != "" && t.Bill == "" && t.Income == "" && t.Amount < 0
}
