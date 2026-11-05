package expenses

import (
	"math"
	"testing"
	"time"

	"github.com/devnyxie/relorum/flexible"
	"github.com/devnyxie/relorum/fx"
)

// The rules on top of the projection (server/flexible): status, the
// month-over-month trend, goals and the cushion.

var flexStart = time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

// salariedInput is days of history: pay on the 10th, rent on the 20th,
// spending a day, starting from open.
func salariedInput(days int, open, pay, rent, daily float64) flexibleInput {
	in := flexibleInput{billNames: map[string]string{"rent": "Rent"}}
	k := &in.known
	k.Setup.Income = []flexible.Income{{ID: "salary", Schedule: flexible.Schedule{Kind: flexible.Monthly, Day: 10}}}
	k.Balance = open
	for i := range days {
		d := flexStart.AddDate(0, 0, i)
		k.Txns = append(k.Txns, flexible.Txn{Date: d, Amount: -daily})
		k.Balance -= daily
		if d.Day() == 10 {
			k.Txns = append(k.Txns, flexible.Txn{Date: d, Amount: pay, Income: "salary"})
			k.Balance += pay
		}
		if d.Day() == 20 {
			k.Txns = append(k.Txns, flexible.Txn{Date: d, Amount: -rent, Bill: "rent"})
			k.Balance -= rent
		}
	}
	k.Today = flexStart.AddDate(0, 0, days-1)
	in.today = k.Today
	return in
}

func TestComputeFlexible_NeedsSetup(t *testing.T) {
	in := salariedInput(90, 4000, 9000, 3000, 150)
	in.known.Setup.Income = nil
	if status, got := computeFlexible(in, 0, 7500, nil); status != flexibleNeedsSetup || got != nil {
		t.Fatalf("got %s %+v, want needs_setup", status, got)
	}
}

func TestComputeFlexible_NotEnoughHistory(t *testing.T) {
	in := salariedInput(4, 4000, 9000, 3000, 150)
	if status, got := computeFlexible(in, 0, 7500, nil); status != flexibleNotEnoughHistory || got != nil {
		t.Fatalf("got %s %+v, want not_enough_history", status, got)
	}
}

// Bank data stopped on Jul 5; payday Jul 10 has passed since, so the
// balance it would start from is surely gone.
func TestComputeFlexible_OutOfDateAfterAMissedPayday(t *testing.T) {
	in := salariedInput(186, 4000, 9000, 3000, 150)
	in.today = in.known.Today.AddDate(0, 0, 7)
	if status, got := computeFlexible(in, 0, 7500, nil); status != flexibleOutOfDate || got != nil {
		t.Fatalf("got %s %+v, want out_of_date", status, got)
	}
	in.today = in.known.Today.AddDate(0, 0, 3)
	if status, _ := computeFlexible(in, 0, 7500, nil); status != flexibleReady {
		t.Fatalf("data three days behind, before payday: %s, want ready", status)
	}
}

func TestComputeFlexible_ShortHistoryHasNoMonthlyExtra(t *testing.T) {
	status, got := computeFlexible(salariedInput(20, 4000, 9000, 3000, 150), 0, 7500, nil)
	if status != flexibleReady {
		t.Fatalf("status %s", status)
	}
	if got.MonthlyExtra != nil {
		t.Fatalf("no projection a month ago, yet monthly extra %.2f", *got.MonthlyExtra)
	}
}

// Grows 1,500 a month (9,000 − 3,000 − 30 × 150), so the low rises by about
// that.
func TestComputeFlexible_GrowingLowAddsMonthlyExtra(t *testing.T) {
	_, got := computeFlexible(salariedInput(200, 4000, 9000, 3000, 150), 0, 7500, nil)
	if got == nil || got.MonthlyExtra == nil {
		t.Fatal("expected a monthly extra value")
	}
	if got.LowIsDropping || math.Abs(*got.MonthlyExtra-1500) > 300 {
		t.Fatalf("expected about 1,500 a month, got %.2f (dropping %v)", *got.MonthlyExtra, got.LowIsDropping)
	}
}

func TestComputeFlexible_DroppingLowAddsNothing(t *testing.T) {
	_, got := computeFlexible(salariedInput(200, 30000, 9000, 3000, 250), 0, 10500, nil)
	if got == nil || got.MonthlyExtra == nil {
		t.Fatal("expected a monthly extra value")
	}
	if !got.LowIsDropping || *got.MonthlyExtra != 0 {
		t.Fatalf("expected dropping with 0 extra, got %v %.2f", got.LowIsDropping, *got.MonthlyExtra)
	}
}

func TestComputeFlexible_GoalsLargerThanTheLowNeverNegative(t *testing.T) {
	_, got := computeFlexible(salariedInput(200, 4000, 9000, 3000, 150), 1_000_000, 7500, nil)
	if got == nil || got.ReadyNow != 0 {
		t.Fatalf("ready now must clamp to 0, got %+v", got)
	}
}

func TestComputeFlexible_CustomCushionOverridesAuto(t *testing.T) {
	in := salariedInput(200, 4000, 9000, 3000, 150)
	const avgMonthlySpend = 10000.0 // automatic cushion = 1,500
	_, auto := computeFlexible(in, 0, avgMonthlySpend, nil)
	zero := 0.0
	_, custom := computeFlexible(in, 0, avgMonthlySpend, &zero)
	if auto == nil || custom == nil {
		t.Fatal("expected results")
	}
	if !auto.CushionIsAuto || custom.CushionIsAuto {
		t.Fatal("cushion_is_auto flags wrong")
	}
	if math.Abs(auto.Cushion-1500) > 0.01 || custom.Cushion != 0 {
		t.Fatalf("cushions wrong: auto %.2f custom %.2f", auto.Cushion, custom.Cushion)
	}
	if math.Abs((custom.ReadyNow-auto.ReadyNow)-1500) > 0.01 {
		t.Fatalf("zero cushion should free up exactly the automatic cushion, got %.2f", custom.ReadyNow-auto.ReadyNow)
	}
}

func TestFlexibleResponse_ShowsTheWorking(t *testing.T) {
	// Day 186 is Jul 5: rent on the 20th and pay on the 10th still ahead.
	_, got := computeFlexible(salariedInput(186, 4000, 9000, 3000, 150), 0, 7500, nil)
	r := newFlexibleResponse(got)
	if r.NextPay == nil || *r.NextPay != "2026-07-10" {
		t.Fatalf("next pay %v, want 2026-07-10", r.NextPay)
	}
	if len(r.BillsDue) != 0 || r.Days != 4 || r.DailyRate != "150.00" {
		t.Errorf("bills %+v, days %d, rate %s", r.BillsDue, r.Days, r.DailyRate)
	}

	// Jul 12: rent on the 20th falls before pay on Aug 10.
	_, got = computeFlexible(salariedInput(193, 4000, 9000, 3000, 150), 0, 7500, nil)
	r = newFlexibleResponse(got)
	if len(r.BillsDue) != 1 || r.BillsDue[0].Name != "Rent" || r.BillsDue[0].Due != "2026-07-20" || r.BillsDue[0].Amount != "3000.00" {
		t.Errorf("bills due %+v, want Rent 3000.00 on 2026-07-20", r.BillsDue)
	}
}

// A cushion set in one currency counts in the scope's at today's rate, and
// falls back to automatic when no rate covers it.
func TestCushionIn(t *testing.T) {
	today := time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC)
	rates := fx.NewTable(map[string]map[time.Time]float64{"PLN": {today: 4}})
	c := &cushion{amount: 400, currency: "PLN"}
	if got := c.in("EUR", rates, today); got == nil || math.Abs(*got-100) > 0.005 {
		t.Fatalf("400 PLN in EUR = %v, want 100", got)
	}
	if got := (&cushion{amount: 1, currency: "XYZ"}).in("EUR", rates, today); got != nil {
		t.Fatalf("unrated cushion = %v, want automatic (nil)", *got)
	}
	if got := (*cushion)(nil).in("EUR", rates, today); got != nil {
		t.Fatal("no cushion: want automatic")
	}
}
