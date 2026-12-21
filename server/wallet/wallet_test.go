package wallet

import (
	"math"
	"testing"
	"time"
)

func TestSettle(t *testing.T) {
	d := func(day int) time.Time { return time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC).AddDate(0, 0, day) }
	m := func(day int, amount float64, payee string) Move {
		dir := " out"
		if amount > 0 {
			dir = " in"
		}
		s := ""
		if payee != "" {
			s = payee + dir
		}
		return Move{Date: d(day), Amount: amount, Payee: payee, Series: s}
	}
	cases := []struct {
		name  string
		moves []Move
		want  []float64
	}{
		{"repaid in instalments", []Move{m(0, -1000, "anna"), m(7, 200, "anna"), m(14, 200, "anna"), m(21, 600, "anna")}, []float64{0, 0, 0, 0}},
		{"partly repaid", []Move{m(0, -1000, "anna"), m(20, 200, "anna")}, []float64{-800, 0}},
		{"the payee's own out first, though another's is nearer",
			[]Move{m(0, -300, "anna"), m(9, -500, "shop"), m(10, 300, "anna")}, []float64{0, -500, 0}},
		{"then the nearest", []Move{m(0, -300, "x"), m(9, -500, "y"), m(10, 300, "")}, []float64{-300, -200, 0}},
		{"back before it went", []Move{m(0, 1000, "group"), m(3, -1000, "agent")}, []float64{0, 0}},
		{"out of reach", []Move{m(0, -1000, "anna"), m(ReachDays+1, 1000, "anna")}, []float64{-1000, 0}},
		{"more back than out: the rest is balance", []Move{m(0, -100, "a"), m(1, 500, "a")}, []float64{0, 0}},
		{"a regular payer's money is income", []Move{m(0, -1000, "family"), m(1, 700, "flatmate"), m(31, 700, "flatmate")}, []float64{-1000, 700, 700}},
		{"a loan's instalments are bills, never cancelled", []Move{
			m(0, -1159.80, "bank"), m(30, -1159.80, "bank"), m(61, -1159.80, "bank"), m(62, 1050, "")}, []float64{-1159.80, -1159.80, -1159.80, 0}},
		{"nor a tracked bill's payment", []Move{{Date: d(0), Amount: -500, Bill: true}, m(1, 500, "")}, []float64{-500, 0}},
		{"weekly money back from someone paid is a repayment",
			[]Move{m(0, -1000, "anna"), m(7, 200, "anna"), m(14, 200, "anna"), m(21, 200, "anna"), m(28, 200, "anna"), m(35, 200, "anna")}, []float64{0, 0, 0, 0, 0, 0}},
	}
	for _, c := range cases {
		got := Settle(c.moves)
		for i := range c.want {
			if math.Abs(got[i]-c.want[i]) > 0.005 {
				t.Errorf("%s: got %v, want %v", c.name, got, c.want)
				break
			}
		}
	}
}

func TestKindOf(t *testing.T) {
	for category, want := range map[string]Kind{"Transfer": Transfer, "Debt & Loans": Transfer, "Cash": Cash, "Groceries": NotMoved, "": NotMoved} {
		if got := KindOf(category); got != want {
			t.Errorf("%q: %d, want %d", category, got, want)
		}
	}
}
