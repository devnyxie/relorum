package expenses

import (
	"math"
	"slices"
	"strconv"
	"testing"
	"time"

	"github.com/devnyxie/relorum/flexible"
	"github.com/devnyxie/relorum/fx"
)

// The rules on top of the projection (server/flexible): status, the
// month-over-month trend, wishes and the cushion.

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

// Bank data ends Jul 5, payday is Jul 10. Whatever the sync, there is a
// number: it's labelled with the last bank update only once that's over
// two days old - a quiet account or pay not booked yet is no reason.
func TestComputeFlexible_NumberWithStaleSyncLabel(t *testing.T) {
	jul := func(d int) time.Time { return time.Date(2026, 7, d, 0, 0, 0, 0, time.UTC) }
	cases := []struct {
		name          string
		today, synced time.Time
		staleSince    time.Time
	}{
		{"payday, salary not booked yet", jul(10), jul(10).Add(9 * time.Hour), time.Time{}},
		{"fresh sync, quiet days", jul(9), jul(9), time.Time{}},
		{"sync two days old", jul(7), jul(5).Add(18 * time.Hour), time.Time{}},
		{"sync three days old", jul(8), jul(5).Add(18 * time.Hour), jul(5)},
		{"sync stopped before a passed payday", jul(14), jul(5), jul(5)},
		{"accounts that don't sync", jul(14), time.Time{}, time.Time{}},
	}
	for _, c := range cases {
		in := salariedInput(186, 4000, 9000, 3000, 150)
		in.today, in.syncedAt = c.today, c.synced
		status, got := computeFlexible(in, 0, 7500, nil)
		if status != flexibleReady || got == nil {
			t.Errorf("%s: %s, want a number", c.name, status)
			continue
		}
		if !got.StaleSince.Equal(c.staleSince) {
			t.Errorf("%s: stale since %v, want %v", c.name, got.StaleSince, c.staleSince)
		}
	}
}

func TestComputeFlexible_ShortHistoryHasNoMonthlyChange(t *testing.T) {
	status, got := computeFlexible(salariedInput(20, 4000, 9000, 3000, 150), 0, 7500, nil)
	if status != flexibleReady {
		t.Fatalf("status %s", status)
	}
	if got.MonthlyChange != nil {
		t.Fatalf("no projection a month ago, yet monthly change %.2f", *got.MonthlyChange)
	}
}

// Grows 1,500 a month (9,000 − 3,000 − 30 × 150), so the low rises by about
// that.
func TestComputeFlexible_GrowingLowRises(t *testing.T) {
	_, got := computeFlexible(salariedInput(200, 4000, 9000, 3000, 150), 0, 7500, nil)
	if got == nil || got.MonthlyChange == nil {
		t.Fatal("expected a monthly change value")
	}
	if math.Abs(*got.MonthlyChange-1500) > 300 {
		t.Fatalf("expected about 1,500 a month, got %.2f", *got.MonthlyChange)
	}
}

func TestComputeFlexible_DroppingLowFalls(t *testing.T) {
	_, got := computeFlexible(salariedInput(200, 30000, 9000, 3000, 250), 0, 10500, nil)
	if got == nil || got.MonthlyChange == nil {
		t.Fatal("expected a monthly change value")
	}
	if *got.MonthlyChange >= 0 {
		t.Fatalf("expected a drop, got %.2f", *got.MonthlyChange)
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
	if len(r.BillsDue) != 0 || r.LowDays != 4 || r.LowDate != "2026-07-09" || r.DailyRate != "150.00" {
		t.Errorf("bills %+v, days %d to %s, rate %s", r.BillsDue, r.LowDays, r.LowDate, r.DailyRate)
	}

	// Jul 12: rent on the 20th falls before pay on Aug 10.
	_, got = computeFlexible(salariedInput(193, 4000, 9000, 3000, 150), 0, 7500, nil)
	r = newFlexibleResponse(got)
	if len(r.BillsDue) != 1 || r.BillsDue[0].Name != "Rent" || r.BillsDue[0].Due != "2026-07-20" || r.BillsDue[0].Amount != "3000.00" {
		t.Errorf("bills due %+v, want Rent 3000.00 on 2026-07-20", r.BillsDue)
	}
}

// Every figure shown is rounded; together they still make the low, whether
// it's before payday, before other income, or today.
func TestFlexibleResponse_AddsUpToTheCent(t *testing.T) {
	uneven := salariedInput(193, 4000, 9000, 3000.337, 150.123)
	sideJob := salariedInput(193, 4000, 9000, 3000.337, 150.123)
	sideJob.known.Setup.Income = append(sideJob.known.Setup.Income, flexible.Income{ID: "side", Name: "Side job", Schedule: flexible.Schedule{Kind: flexible.Monthly, Day: 22}})
	for i := range sideJob.known.Txns {
		if d := sideJob.known.Txns[i].Date; d.Day() == 22 {
			sideJob.known.Txns = append(sideJob.known.Txns, flexible.Txn{Date: d, Amount: 5000.555, Income: "side"})
		}
	}
	slices.SortStableFunc(sideJob.known.Txns, func(a, b flexible.Txn) int { return a.Date.Compare(b.Date) })
	idle := salariedInput(193, 4000, 9000, 3000, 0)
	for name, in := range map[string]flexibleInput{"uneven": uneven, "side job": sideJob, "nothing going out by the low": idle} {
		_, got := computeFlexible(in, 0, 7500, nil)
		r := newFlexibleResponse(got)
		num := func(s string) int64 {
			v, err := strconv.ParseFloat(s, 64)
			if err != nil {
				t.Fatal(err)
			}
			return cents(v)
		}
		sum := num(r.Balance) - num(r.EverydayByLow) - num(r.MarginByLow)
		for _, b := range r.BillsDue {
			if b.Due <= r.LowDate {
				sum -= num(b.Amount)
			}
		}
		for _, inc := range r.IncomeDue {
			if inc.Due <= r.LowDate {
				sum += num(inc.Amount)
			}
		}
		if sum != num(r.ProjectedLow) {
			t.Errorf("%s: adds up to %d, low is %s", name, sum, r.ProjectedLow)
		}
		if math.Abs(float64(num(r.MarginByLow))/100-got.Projection.Margin) > 0.03 {
			t.Errorf("%s: margin %s, really %.4f", name, r.MarginByLow, got.Projection.Margin)
		}
		if name == "side job" && (len(r.IncomeDue) != 1 || r.IncomeDue[0].Name != "Side job") {
			t.Errorf("income due %+v, want Side job once", r.IncomeDue)
		}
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
