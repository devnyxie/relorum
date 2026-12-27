package flexible

import (
	"maps"
	"math"
	"slices"
	"testing"
	"time"

	"github.com/devnyxie/relorum/wallet"
)

// payday28 is the real account's setup: the 28th, the Friday before a
// weekend.
var payday28 = Setup{Income: []Income{{ID: "salary", Schedule: Schedule{Kind: Monthly, Day: 28, Weekend: WeekendBefore}}}}

// history is two months of 100 a day, salary on its due dates and rent
// on the 4th, with this month's rent landing on rentDay instead.
func history(today time.Time, rentDay int) Known {
	k := Known{Today: today, Setup: payday28, Balance: 5000}
	for d := date(2026, 8, 25); !d.After(today); d = d.AddDate(0, 0, 1) {
		k.Txns = append(k.Txns, Txn{Date: d, Amount: -100})
		if d.Day() == 28 {
			k.Txns = append(k.Txns, Txn{Date: d, Amount: 9000, Income: "salary"})
		}
		if (d.Month() < today.Month() && d.Day() == 4) || (d.Month() == today.Month() && d.Day() == rentDay) {
			k.Txns = append(k.Txns, Txn{Date: d, Amount: -3000, Bill: "rent"})
		}
	}
	return k
}

func project(t *testing.T, k Known) float64 {
	t.Helper()
	low, ok := Project(k)
	if !ok {
		t.Fatal("no answer")
	}
	return low
}

// Buying a wish lowers the low by its price and no more: it doesn't raise
// the everyday rate the rest of the cycle is projected at.
func TestProject_WishBoughtCostsItsPriceOnly(t *testing.T) {
	today := date(2026, 11, 10)
	k := history(today, 4)
	before := project(t, k)
	k.Txns = append(k.Txns, Txn{Date: today, Amount: -1500, Wish: true})
	k.Balance -= 1500
	if got := project(t, k); math.Abs(got-(before-1500)) > 0.005 {
		t.Errorf("low %.2f after buying, want %.2f", got, before-1500)
	}
}

// A loan nobody tracked, charged like a bill, is due on its own date
// rather than spread over every day: once paid, it's not owed again.
func TestProject_UntrackedLoanIsDueNotDaily(t *testing.T) {
	today := date(2026, 11, 10)
	k := history(today, 4)
	tracked := project(t, k)
	for _, d := range []time.Time{date(2026, 9, 5), date(2026, 10, 5), date(2026, 11, 5)} {
		k.Txns = append(k.Txns, Txn{Date: d, Amount: -1160, Series: "loan"})
		k.Balance -= 1160
	}
	slices.SortStableFunc(k.Txns, func(a, b Txn) int { return a.Date.Compare(b.Date) })
	p, _ := Explain(k)
	if math.Abs(p.Low-(tracked-3*1160)) > 0.005 {
		t.Errorf("low %.2f, want %.2f: the loans paid, not a higher daily rate (%.2f a day)", p.Low, tracked-3*1160, p.DailyRate)
	}
	if len(p.Bills) != 0 {
		t.Errorf("bills due %+v: the next loan comes after payday", p.Bills)
	}
}

// The −809.75 bug: rent came a day early and was taken off twice.
func TestProject_BillPaidEarlyIsNotCountedAgain(t *testing.T) {
	today := date(2026, 11, 3)
	early := project(t, history(today, 3))
	// Nov 4 to Nov 26: spending only, rent is done until December.
	want := 5000 - 23*100.0
	if math.Abs(early-want) > 400 {
		t.Errorf("rent paid on the 3rd: low %.0f, want about %.0f", early, want)
	}
}

func TestProject_BillRunningLateIsStillOwed(t *testing.T) {
	// Rent due on the 4th hasn't come by the 5th.
	k := history(date(2026, 11, 5), 0)
	if low, onTime := project(t, k), project(t, history(date(2026, 11, 5), 4)); low > onTime-2500 {
		t.Errorf("late rent: low %.0f, with rent paid %.0f; the 3,000 should still be owed", low, onTime)
	}
}

func TestProject_StopsAtPayday(t *testing.T) {
	// Nov 27 is the Friday before the 28th: Nov 26 is the last day to last.
	k := history(date(2026, 11, 20), 4)
	want := 5000 - 6*100.0
	if low := project(t, k); math.Abs(low-want) > 300 {
		t.Errorf("low %.0f, want about %.0f: six days of spending to Nov 26", low, want)
	}
}

func TestProject_NeedsSetup(t *testing.T) {
	k := history(date(2026, 11, 3), 3)
	k.Setup = Setup{}
	if _, ok := Project(k); ok {
		t.Error("without a payday from setup there's no answer")
	}
}

func TestExplain_ShowsItsWorking(t *testing.T) {
	k := history(date(2026, 11, 20), 4)
	k.Txns = append(k.Txns, Txn{Date: date(2026, 10, 22), Amount: -50, Bill: "phone"}, Txn{Date: date(2026, 11, 20), Amount: -50, Bill: "phone"})
	k.Setup.Bills = []BillSetup{{ID: "phone", IntervalDays: 5}}
	p, ok := Explain(k)
	if !ok {
		t.Fatal("no answer")
	}
	if !p.NextPay.Equal(date(2026, 11, 27)) || p.Days != 6 {
		t.Errorf("next pay %s over %d days, want Nov 27 over 6", p.NextPay.Format(time.DateOnly), p.Days)
	}
	if math.Abs(p.DailyRate-100) > 1 {
		t.Errorf("daily rate %.2f, want 100", p.DailyRate)
	}
	// Two charges a month apart: monthly, whatever was stated.
	if len(p.Bills) != 0 {
		t.Errorf("bills due %+v, want none before payday", p.Bills)
	}
}

func TestBills_OneChargeUsesTheStatedInterval(t *testing.T) {
	k := history(date(2026, 11, 5), 4)
	k.Txns = append(k.Txns, Txn{Date: date(2026, 10, 30), Amount: -60, Bill: "gym"})
	k.Setup.Bills = []BillSetup{{ID: "gym", IntervalDays: 7}}
	p, _ := Explain(k)
	n := 0
	for _, b := range p.Bills {
		if b.ID == "gym" {
			n++
		}
	}
	// Weekly from Oct 30: Nov 6, 13, 20 before payday on Nov 27 (Nov 27
	// itself is payday, so the 26th is the last day counted).
	if n != 3 {
		t.Errorf("gym due %d times, want 3", n)
	}
}

func TestBills_EndedIsNeverProjected(t *testing.T) {
	k := history(date(2026, 11, 5), 4)
	k.Txns = append(k.Txns, Txn{Date: date(2026, 10, 12), Amount: -45, Bill: "hbo"})
	with, _ := Explain(k)
	k.Setup.Bills = []BillSetup{{ID: "hbo", Out: &Out{}}}
	without, _ := Explain(k)
	if math.Abs((without.Low-with.Low)-45) > 0.01 {
		t.Errorf("cancelling hbo moved the low by %.2f, want 45", without.Low-with.Low)
	}
}

// A loan whose last payment falls before payday is still owed that once,
// and not after.
func TestBills_LastPaymentIsTheLastProjected(t *testing.T) {
	k := history(date(2026, 11, 5), 4)
	k.Txns = append(k.Txns, Txn{Date: date(2026, 10, 30), Amount: -50, Bill: "loan"})
	k.Setup.Bills = []BillSetup{{ID: "loan", IntervalDays: 7}}
	open, _ := Explain(k)
	k.Setup.Bills[0].Out = &Out{From: date(2026, 11, 14)}
	last, _ := Explain(k)
	// Weekly: Nov 6, 13, 20 open-ended; the last payment Nov 13 drops the 20th.
	if math.Abs((last.Low-open.Low)-50) > 0.01 {
		t.Errorf("ending the loan after Nov 13 moved the low by %.2f, want 50", last.Low-open.Low)
	}
}

// A paused bill is due again the day it comes back.
func TestBills_PausedIsDueOnResume(t *testing.T) {
	k := history(date(2026, 11, 5), 4)
	k.Txns = append(k.Txns, Txn{Date: date(2026, 10, 30), Amount: -50, Bill: "gym"})
	k.Setup.Bills = []BillSetup{{ID: "gym", IntervalDays: 7}}
	open, _ := Explain(k)
	k.Setup.Bills[0].Out = &Out{Until: date(2026, 11, 24)}
	paused, _ := Explain(k)
	// Nov 6, 13, 20 become one payment on Nov 24.
	if math.Abs((paused.Low-open.Low)-100) > 0.01 {
		t.Errorf("pausing until Nov 24 moved the low by %.2f, want 100", paused.Low-open.Low)
	}
}

// The daily rate is what's left of the money out once bills, wishes, money
// moved and one-offs are taken off.
func TestExplain_EverydayBasisMakesTheRate(t *testing.T) {
	today := date(2026, 11, 10)
	k := history(today, 4)
	k.Txns = append(k.Txns,
		Txn{Date: today, Amount: -700, Wish: true},
		Txn{Date: today, Amount: -2500, Move: wallet.Transfer, Payee: "Friend"},
		Txn{Date: today, Amount: -2000, Payee: "Laptop shop"},
	)
	p, ok := Explain(k)
	if !ok {
		t.Fatal("no answer")
	}
	e := p.Everyday
	if len(e.OneOffs) != 1 || e.OneOffs[0].Payee != "Laptop shop" || e.OneOffs[0].Amount != 2000 {
		t.Fatalf("one-offs %+v, want the laptop", e.OneOffs)
	}
	if e.Wishes != 700 || e.Moved != 2500 {
		t.Errorf("wishes %.2f moved %.2f, want 700 and 2500", e.Wishes, e.Moved)
	}
	left := e.MoneyOut - e.Bills - e.Wishes - e.Moved - e.OneOffs[0].Amount
	if math.Abs(left/float64(e.Days)-p.DailyRate) > 0.005 {
		t.Errorf("%.2f over %d days, rate %.2f", left, e.Days, p.DailyRate)
	}
}

func TestExplain_BillsNotDue(t *testing.T) {
	today := date(2026, 11, 10)
	k := history(today, 4)
	k.Txns = append(k.Txns, Txn{Date: date(2026, 11, 1), Amount: -900, Bill: "insurance"})
	k.Setup.Bills = []BillSetup{
		{ID: "rent"},
		{ID: "insurance", IntervalDays: 365},
		{ID: "gym"},
		{ID: "old", Out: &Out{}},
	}
	p, ok := Explain(k)
	if !ok {
		t.Fatal("no answer")
	}
	got := map[string]time.Time{}
	for _, b := range p.NotDue {
		got[b.ID] = b.Next
	}
	want := map[string]time.Time{"insurance": date(2027, 11, 1), "gym": {}}
	if p.NextPay.After(date(2026, 12, 4)) {
		t.Fatalf("next pay %s", p.NextPay)
	}
	want["rent"] = date(2026, 12, 4)
	if !maps.Equal(got, want) {
		t.Errorf("not due %v, want %v", got, want)
	}
}
