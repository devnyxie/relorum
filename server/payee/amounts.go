package payee

// Range is the amounts a rule takes from its payee; nil is every amount.
type Range struct{ Min, Max float64 }

const (
	// Slack around learned amounts, so a few groszy of rounding still match.
	amountSlack = 0.05
	// Charges spread wider than this (of their mean) have no usual amount.
	steadySpread = 0.2
)

// Learn is the range a rule takes from charges between lo and hi, averaging
// mean. ok is false when they have no usual amount: following them means
// checking each new charge.
func Learn(lo, hi, mean float64) (Range, bool) {
	if mean <= 0 || (hi-lo)/mean > steadySpread {
		return Range{}, false
	}
	return Widen(lo, hi), true
}

// Widen is lo to hi with the slack of a learned range.
func Widen(lo, hi float64) Range {
	return Range{Min: round2(lo * (1 - amountSlack)), Max: round2(hi * (1 + amountSlack))}
}

// Overlap is whether two rules on one payee would take the same charges.
func Overlap(a, b *Range) bool {
	return a == nil || b == nil || (a.Min <= b.Max && b.Min <= a.Max)
}

func round2(v float64) float64 { return float64(int64(v*100+0.5)) / 100 }
