package expenses

import (
	"math"
	"testing"
	"time"

	"github.com/devnyxie/relorum/balance"
)

var replayStart = time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

// account is a calendar-dated history: what moves on each day.
type account struct {
	open  float64
	flows func(day time.Time, i int) float64
}

func (a account) history(days int) []balance.Point {
	points := make([]balance.Point, 0, days)
	bal := a.open
	for i := 0; i < days; i++ {
		d := replayStart.AddDate(0, 0, i)
		flow := a.flows(d, i)
		bal += flow
		if i == 0 {
			flow = 0
		}
		points = append(points, balance.Point{Date: d, Balance: bal, Net: flow})
	}
	return points
}

// salaried: pay on the 10th, rent on the 20th, steady daily spending.
func salaried(pay, rent, daily float64) func(time.Time, int) float64 {
	return func(d time.Time, _ int) float64 {
		f := -daily
		if d.Day() == 10 {
			f += pay
		}
		if d.Day() == 20 {
			f -= rent
		}
		return f
	}
}

// truthAt is what was really safe to move on day i: the lowest the balance
// went over the following month.
func truthAt(h []balance.Point, i int) float64 {
	low := h[i].Balance
	for j := i; j < len(h) && j <= i+replayHorizonDays; j++ {
		low = math.Min(low, h[j].Balance)
	}
	return low
}

func replayFloor(t *testing.T, h []balance.Point, i int, bills []rareBill, spend float64) float64 {
	t.Helper()
	f, ok := newDailyLedger(h[:i+1]).floor(h[i].Date, bills, spend)
	if !ok {
		t.Fatalf("replay gave no floor on day %d", i)
	}
	return f
}

const typicalSpend = 3000 + 30*150

// This account grows by 1,500 a month. Right after payday the week's
// smoothing still holds the pre-payday low, so the floor may sit up to one
// month's growth under the truth - cautious, never generous.
func TestReplay_SteadyAccountMatchesWhatHappens(t *testing.T) {
	h := account{open: 4000, flows: salaried(9000, 3000, 150)}.history(240)
	const monthlyGrowth = 9000 - 3000 - 30*150
	for i := 160; i < 210; i++ {
		got, want := replayFloor(t, h, i, nil, typicalSpend), truthAt(h, i)
		if got > want+300 || got < want-monthlyGrowth-300 {
			t.Errorf("day %d: replay %.0f, really %.0f", i, got, want)
		}
	}
}

// The case that started this (docs/flexible-replay.md): one old dip pinned
// the old 90-day-low floor to zero for three months although the account
// was fine.
func TestReplay_OldOneOffDipDoesNotPinTheAnswer(t *testing.T) {
	dipDay := 130
	steady := salaried(9000, 3000, 150)
	h := account{open: 4000, flows: func(d time.Time, i int) float64 {
		if i == dipDay {
			return steady(d, i) - 4000
		}
		return steady(d, i)
	}}.history(240)

	i := dipDay + 70
	replay := replayFloor(t, h, i, nil, typicalSpend)
	ninetyDayLow := math.Inf(1)
	for j := i - 89; j <= i; j++ {
		ninetyDayLow = math.Min(ninetyDayLow, h[j].Balance)
	}
	if replay < ninetyDayLow+3000 {
		t.Fatalf("replay %.0f should be well above the dip-pinned 90-day low %.0f", replay, ninetyDayLow)
	}
	if want := truthAt(h, i); math.Abs(replay-want) > 400 {
		t.Fatalf("replay %.0f, really %.0f", replay, want)
	}
}

func TestReplay_SteadyAcrossPayday(t *testing.T) {
	h := account{open: 4000, flows: salaried(9000, 3000, 150)}.history(240)
	payday := 0
	for i := 200; i < 240; i++ {
		if h[i].Date.Day() == 10 {
			payday = i
			break
		}
	}
	before, on := replayFloor(t, h, payday-1, nil, typicalSpend), replayFloor(t, h, payday, nil, typicalSpend)
	if math.Abs(before-on) > 300 {
		t.Fatalf("floor jumps across payday: %.0f before, %.0f on payday", before, on)
	}
}

func TestReplay_DecliningAccountDoesNotOverPromise(t *testing.T) {
	h := account{open: 30000, flows: salaried(9000, 3000, 250)}.history(240)
	for _, i := range []int{180, 195, 210} {
		if got, want := replayFloor(t, h, i, nil, 3000+30*250), truthAt(h, i); got > want+300 {
			t.Errorf("day %d: replay %.0f promises more than the real low %.0f", i, got, want)
		}
	}
}

// Irregular pay falls back to the worst month: never above the typical one.
func TestReplay_IrregularIncomeUsesTheWorstMonth(t *testing.T) {
	gaps := []int{38, 46, 41, 49, 37, 44}
	paydays := map[int]bool{}
	for d, k := 5, 0; d < 260; d, k = d+gaps[k%len(gaps)], k+1 {
		paydays[d] = true
	}
	h := account{open: 9000, flows: func(d time.Time, i int) float64 {
		f := -150.0
		if paydays[i] {
			f += 10500
		}
		if d.Day() == 20 {
			f -= 3000
		}
		return f
	}}.history(260)

	i := 220
	l := newDailyLedger(h[:i+1])
	if l.paydays(h[i].Date, typicalSpend).regular(h[i].Date) {
		t.Fatal("pay every 37-49 days should not count as regular")
	}
	if got, want := replayFloor(t, h, i, nil, typicalSpend), truthAt(h, i); got > want+300 {
		t.Fatalf("replay %.0f promises more than the real low %.0f", got, want)
	}
}

func TestReplay_RareBillDueThisMonthComesOff(t *testing.T) {
	h := account{open: 4000, flows: salaried(9000, 3000, 150)}.history(240)
	i := 200
	quarterly := []rareBill{{LastSeen: h[i].Date.AddDate(0, 0, -80), IntervalDays: 91, Amount: 1800}}
	notYet := []rareBill{{LastSeen: h[i].Date.AddDate(0, 0, -20), IntervalDays: 91, Amount: 1800}}

	without := replayFloor(t, h, i, nil, typicalSpend)
	if got := replayFloor(t, h, i, quarterly, typicalSpend); math.Abs(without-1800-got) > 0.01 {
		t.Fatalf("a bill due in 11 days should come off: %.0f vs %.0f", got, without)
	}
	if got := replayFloor(t, h, i, notYet, typicalSpend); got != without {
		t.Fatalf("a bill not due for 71 days should not: %.0f vs %.0f", got, without)
	}
}

func TestReplay_FloorIsTheLowestOfTheLastWeek(t *testing.T) {
	h := account{open: 4000, flows: salaried(9000, 3000, 150)}.history(240)
	i := 205
	l := newDailyLedger(h[:i+1])
	want := math.Inf(1)
	for k := 0; k < replaySmoothDays; k++ {
		if v, ok := l.projectedLow(h[i-k].Date, nil, typicalSpend); ok {
			want = math.Min(want, v)
		}
	}
	if got := replayFloor(t, h, i, nil, typicalSpend); got != want {
		t.Fatalf("floor %.2f, lowest of the week %.2f", got, want)
	}
}

func TestReplay_TooLittleHistoryHasNoFloor(t *testing.T) {
	h := account{open: 4000, flows: salaried(9000, 3000, 150)}.history(45)
	if _, ok := newDailyLedger(h).floor(h[len(h)-1].Date, nil, typicalSpend); ok {
		t.Fatal("under two months of history should give no replay floor")
	}
}

// Floors stay within the steady band (at most a month's growth under the
// truth) on every day of the stretch, and at most generous by over.
func assertTracksTruth(t *testing.T, h []balance.Point, from, to int, monthlyGrowth, over float64) {
	t.Helper()
	for i := from; i < to; i++ {
		got, want := replayFloor(t, h, i, nil, typicalSpend), truthAt(h, i)
		if got > want+over+300 || got < want-monthlyGrowth-300 {
			t.Errorf("%s: replay %.0f, really %.0f", h[i].Date.Format("2006-01-02 Mon"), got, want)
		}
	}
}

// Pay due on the 1st arrives the next Monday when the 1st is a weekend, so
// some months it lands later than the month before. The day before such a
// payday must not replay a whole month without pay. A cycle the weekend
// stretches costs up to three days' spending nobody could foresee.
func TestReplay_PayMovedByAWeekendKeepsTheFloor(t *testing.T) {
	h := account{open: 4000, flows: func(d time.Time, _ int) float64 {
		f := -150.0
		due := time.Date(d.Year(), d.Month(), 1, 0, 0, 0, 0, time.UTC)
		for due.Weekday() == time.Saturday || due.Weekday() == time.Sunday {
			due = due.AddDate(0, 0, 1)
		}
		if d.Equal(due) {
			f += 9000
		}
		if d.Day() == 9 {
			f -= 3000
		}
		return f
	}}.history(300)
	assertTracksTruth(t, h, 150, 260, 9000-3000-30*150, 3*150)
}

// Pay on the 28th, rent on the 4th: months of different lengths put the 4th
// six days after payday in one month and seven in another. Lining up by pay
// cycle alone would pull last month's rent into the replay a second time.
func TestReplay_MonthLengthsDoNotMisplaceRent(t *testing.T) {
	h := account{open: 4000, flows: func(d time.Time, _ int) float64 {
		f := -150.0
		if d.Day() == 28 {
			f += 9000
		}
		if d.Day() == 4 {
			f -= 3000
		}
		return f
	}}.history(300)
	assertTracksTruth(t, h, 150, 260, 9000-3000-30*150, 0)
}
