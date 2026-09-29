package expenses

import (
	"math"
	"testing"
	"time"

	"github.com/devnyxie/relorum/balance"
)

var flexibleBase = time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

// sawtooth builds one balance point per day for a 30-day pay cycle: the
// balance falls 300 a day and jumps by payday on the last day of each
// cycle, so the lows sit right before payday.
func sawtooth(days int, start, payday float64) []balance.Point {
	points := make([]balance.Point, 0, days)
	bal := start
	for i := 0; i < days; i++ {
		if i%30 == 29 {
			bal += payday
		} else {
			bal -= 300
		}
		points = append(points, balance.Point{Date: flexibleBase.AddDate(0, 0, i), Balance: bal})
	}
	return points
}

func flexibleDay(i int) time.Time { return flexibleBase.AddDate(0, 0, i) }

func TestComputeFlexible_SameAnswerBeforeAndOnPayday(t *testing.T) {
	history := sawtooth(120, 12000, 9000)

	beforePayday := computeFlexible(history[:119], 0, 0, nil, flexibleDay(118))
	onPayday := computeFlexible(history, 0, 0, nil, flexibleDay(119))
	if beforePayday == nil || onPayday == nil {
		t.Fatal("expected a result on both days")
	}
	if math.Abs(beforePayday.ReadyNow-onPayday.ReadyNow) > 0.01 {
		t.Fatalf("ready now differs across payday: %.2f vs %.2f", beforePayday.ReadyNow, onPayday.ReadyNow)
	}
	if beforePayday.MonthlyExtra == nil || onPayday.MonthlyExtra == nil {
		t.Fatal("expected a monthly extra with 120 days of history")
	}
	if math.Abs(*beforePayday.MonthlyExtra-300) > 0.01 || math.Abs(*onPayday.MonthlyExtra-300) > 0.01 {
		t.Fatalf("monthly extra should be 300 both days, got %.2f and %.2f", *beforePayday.MonthlyExtra, *onPayday.MonthlyExtra)
	}
}

func TestComputeFlexible_NotEnoughHistory(t *testing.T) {
	history := sawtooth(10, 12000, 9000)
	if got := computeFlexible(history, 0, 0, nil, flexibleDay(9)); got != nil {
		t.Fatalf("expected nil under 14 days of history, got %+v", got)
	}
}

func TestComputeFlexible_ShortHistoryHasNoMonthlyExtra(t *testing.T) {
	history := sawtooth(40, 12000, 9000)
	got := computeFlexible(history, 0, 0, nil, flexibleDay(39))
	if got == nil {
		t.Fatal("expected a result with 40 days of history")
	}
	if got.MonthlyExtra != nil {
		t.Fatalf("expected no monthly extra under 60 days, got %.2f", *got.MonthlyExtra)
	}
}

func TestComputeFlexible_DroppingLowestPointAddsNothing(t *testing.T) {
	history := sawtooth(120, 12000, 8000)
	got := computeFlexible(history, 0, 0, nil, flexibleDay(119))
	if got == nil || got.MonthlyExtra == nil {
		t.Fatal("expected a monthly extra value")
	}
	if !got.LowestIsDropping {
		t.Fatal("expected LowestIsDropping")
	}
	if *got.MonthlyExtra != 0 {
		t.Fatalf("expected 0 extra when the low is dropping, got %.2f", *got.MonthlyExtra)
	}
}

func TestComputeFlexible_GoalsLargerThanLowestBalanceNeverNegative(t *testing.T) {
	history := sawtooth(120, 12000, 9000)
	got := computeFlexible(history, 1_000_000, 0, nil, flexibleDay(119))
	if got == nil {
		t.Fatal("expected a result")
	}
	if got.ReadyNow != 0 {
		t.Fatalf("ready now must clamp to 0, got %.2f", got.ReadyNow)
	}
}

func TestComputeFlexible_CustomCushionOverridesAuto(t *testing.T) {
	history := sawtooth(120, 12000, 9000)
	avgMonthlySpend := 10000.0 // automatic cushion = 1,500

	auto := computeFlexible(history, 0, avgMonthlySpend, nil, flexibleDay(119))
	zero := 0.0
	custom := computeFlexible(history, 0, avgMonthlySpend, &zero, flexibleDay(119))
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
