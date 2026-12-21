package flexible

import (
	"math"
	"testing"
	"time"

	"github.com/devnyxie/relorum/wallet"
)

func TestSettle(t *testing.T) {
	d := func(day int) time.Time { return date(2026, 11, 1).AddDate(0, 0, day) }
	tr := func(day int, amount float64, who string) Txn {
		dir := "out"
		if amount > 0 {
			dir = "in"
		}
		// The bank groups each direction into its own series.
		return Txn{Date: d(day), Amount: amount, Series: who + " " + dir, Payee: who, Move: wallet.Transfer}
	}
	cash := func(day int, amount float64) Txn { return Txn{Date: d(day), Amount: amount, Move: wallet.Cash} }
	const month = 4500 // a big transfer is 450 or more
	cases := []struct {
		name  string
		moved []Txn
		want  float64 // what still counts as spending
	}{
		{"lent 1000, repaid in full", []Txn{tr(1, -1000, "anna"), tr(8, 1000, "anna")}, 0},
		{"lent 1000, repaid 5 x 200", []Txn{tr(1, -1000, "anna"), tr(8, 200, "anna"), tr(15, 200, "anna"), tr(22, 200, "anna"), tr(29, 200, "anna"), tr(36, 200, "anna")}, 0},
		{"repaid before it was lent", []Txn{tr(1, 1000, "group"), tr(4, -1000, "travel agent")}, 0},
		{"lent 1000, 200 back: 800 left is big, a decision", []Txn{tr(1, -1000, "anna"), tr(20, 200, "anna")}, 0},
		{"lent 300, nothing back: small, a habit", []Txn{tr(1, -300, "anna")}, 300},
		{"cash round trip", []Txn{tr(1, -1000, "friend"), cash(2, 1000), cash(15, 1000), cash(15, -1000)}, 0},
		{"ATM 400, cash spent without updating", []Txn{cash(1, -400)}, 400},
		{"ATM 1200, cash spent: big, still spending", []Txn{cash(1, -1200)}, 1200},
		{"ATM 400 logged in cash, then cash spent", []Txn{cash(1, -400), cash(1, 400), cash(20, -400)}, 400},
		{"gift in, nothing out: balance only", []Txn{tr(5, 500, "grandma")}, 0},
		{"many small both ways nets", []Txn{tr(1, -80, "a"), tr(2, -60, "b"), tr(3, 50, "a")}, 90},
		{"a flatmate's monthly share is income, not a repayment", []Txn{
			tr(0, -1000, "family"), tr(1, 700, "flatmate"), tr(31, 700, "flatmate"),
		}, -1400},
	}
	for _, c := range cases {
		got := 0.0
		for _, x := range settle(c.moved, month) {
			got -= x.Amount
		}
		if math.Abs(got-c.want) > 0.005 {
			t.Errorf("%s: counts %.2f, want %.2f", c.name, got, c.want)
		}
	}
}
