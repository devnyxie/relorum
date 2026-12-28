package refunds

import (
	"cmp"
	"math"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/devnyxie/relorum/wallet"
)

// Match is why two payments look like a purchase and its refund, best
// first. Only a reference is sure enough to link without asking.
type Match int

const (
	ByReference Match = iota
	ByPayee
	ByAmount
	NoMatch
)

const (
	// A purchase can be covered shortly before it's charged.
	coveredBeforeDays = 14
	refundedAfterDays = 180
	// Amounts alone only hint at a match this close together.
	sameAmountDays  = 7
	sameAmountSlack = 0.005
	// Shorter names turn up in bank text by chance.
	minPayeeLength = 4
)

// side is what matching reads of a payment.
type side struct {
	date        time.Time
	amount      float64 // what's left of it
	payee       string  // the bank's name for the other party
	name        string  // the merchant's
	description string
	category    string
}

// Bank text such as "Zwrot BLIK … ref:222 do transakcji ref:111".
var refundReference = regexp.MustCompile(`do transakcji ref:(\d+)`)

func references(credit, purchase string) bool {
	m := refundReference.FindStringSubmatch(credit)
	return m != nil && slices.Contains(strings.FieldsFunc(purchase, func(r rune) bool { return r == ' ' || r == ',' }), "ref:"+m[1])
}

func matchOf(credit, purchase side) Match {
	if references(credit.description, purchase.description) {
		return ByReference
	}
	// Money moved already cancels out by itself (wallet.Settle).
	if wallet.KindOf(credit.category) != wallet.NotMoved || wallet.KindOf(purchase.category) != wallet.NotMoved {
		return NoMatch
	}
	days := credit.date.Sub(purchase.date).Hours() / 24
	if days >= 0 && credit.amount <= purchase.amount && samePayee(credit, purchase) {
		return ByPayee
	}
	if math.Abs(days) <= sameAmountDays && math.Abs(credit.amount-purchase.amount) <= sameAmountSlack*purchase.amount {
		return ByAmount
	}
	return NoMatch
}

// samePayee also looks for the shop in the refund's bank text: some banks
// leave its name out of the refund itself.
func samePayee(credit, purchase side) bool {
	if credit.name != "" && strings.EqualFold(credit.name, purchase.name) {
		return true
	}
	return len(purchase.payee) >= minPayeeLength &&
		strings.Contains(strings.ToLower(credit.description), strings.ToLower(purchase.payee))
}

// rank puts the likeliest first: by match, then the nearest in time.
func rank(found []Candidate) {
	slices.SortStableFunc(found, func(a, b Candidate) int {
		return cmp.Or(cmp.Compare(a.match, b.match), cmp.Compare(a.gap, b.gap))
	})
}
