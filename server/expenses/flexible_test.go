package expenses

import (
	"math"
	"testing"
	"time"

	"github.com/devnyxie/relorum/fx"
)

// The rules on top of the floor: history needed, the month-over-month trend,
// goals and the cushion. Floor scenarios are in flexible_replay_test.go.

func TestComputeFlexible_NotEnoughHistory(t *testing.T) {
	h := account{open: 4000, flows: salaried(9000, 3000, 150)}.history(45)
	if got := computeFlexible(h, nil, 0, typicalSpend, nil, h[len(h)-1].Date); got != nil {
		t.Fatalf("expected nil under two months of history, got %+v", got)
	}
}

func TestComputeFlexible_ShortHistoryHasNoMonthlyExtra(t *testing.T) {
	h := account{open: 4000, flows: salaried(9000, 3000, 150)}.history(75)
	got := computeFlexible(h, nil, 0, typicalSpend, nil, h[len(h)-1].Date)
	if got == nil {
		t.Fatal("expected a result with 75 days of history")
	}
	if got.MonthlyExtra != nil {
		t.Fatalf("expected no monthly extra without a floor a month ago, got %.2f", *got.MonthlyExtra)
	}
}

// Grows 1,500 a month, so the projected low should rise by about that.
func TestComputeFlexible_GrowingLowAddsMonthlyExtra(t *testing.T) {
	h := account{open: 4000, flows: salaried(9000, 3000, 150)}.history(200)
	got := computeFlexible(h, nil, 0, typicalSpend, nil, h[len(h)-1].Date)
	if got == nil || got.MonthlyExtra == nil {
		t.Fatal("expected a monthly extra value")
	}
	if got.LowIsDropping || math.Abs(*got.MonthlyExtra-1500) > 300 {
		t.Fatalf("expected about 1,500 a month, got %.2f (dropping %v)", *got.MonthlyExtra, got.LowIsDropping)
	}
}

func TestComputeFlexible_DroppingLowAddsNothing(t *testing.T) {
	h := account{open: 30000, flows: salaried(9000, 3000, 250)}.history(200)
	got := computeFlexible(h, nil, 0, 3000+30*250, nil, h[len(h)-1].Date)
	if got == nil || got.MonthlyExtra == nil {
		t.Fatal("expected a monthly extra value")
	}
	if !got.LowIsDropping {
		t.Fatal("expected LowIsDropping")
	}
	if *got.MonthlyExtra != 0 {
		t.Fatalf("expected 0 extra when the low is dropping, got %.2f", *got.MonthlyExtra)
	}
}

func TestComputeFlexible_GoalsLargerThanTheLowNeverNegative(t *testing.T) {
	h := account{open: 4000, flows: salaried(9000, 3000, 150)}.history(200)
	got := computeFlexible(h, nil, 1_000_000, typicalSpend, nil, h[len(h)-1].Date)
	if got == nil {
		t.Fatal("expected a result")
	}
	if got.ReadyNow != 0 {
		t.Fatalf("ready now must clamp to 0, got %.2f", got.ReadyNow)
	}
}

func TestComputeFlexible_CustomCushionOverridesAuto(t *testing.T) {
	h := account{open: 4000, flows: salaried(9000, 3000, 150)}.history(200)
	const avgMonthlySpend = 10000.0 // automatic cushion = 1,500
	day := h[len(h)-1].Date

	auto := computeFlexible(h, nil, 0, avgMonthlySpend, nil, day)
	zero := 0.0
	custom := computeFlexible(h, nil, 0, avgMonthlySpend, &zero, day)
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
