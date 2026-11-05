package flexible

import (
	"testing"
	"time"
)

func date(y int, m time.Month, d int) time.Time { return time.Date(y, m, d, 0, 0, 0, 0, time.UTC) }

func TestSchedule_MonthlyFridayBeforeMatchesRealPaydays(t *testing.T) {
	s := Schedule{Kind: Monthly, Day: 28, Weekend: WeekendBefore}
	got := s.Dates(date(2026, 6, 1), date(2026, 11, 30))
	want := []time.Time{date(2026, 6, 26), date(2026, 7, 28), date(2026, 8, 28), date(2026, 9, 28), date(2026, 10, 28), date(2026, 11, 27)}
	assertDates(t, got, want)
}

func TestSchedule_Next(t *testing.T) {
	monthly := Schedule{Kind: Monthly, Day: 28, Weekend: WeekendBefore}
	cases := []struct {
		name string
		s    Schedule
		day  time.Time
		want time.Time
	}{
		{"before this month's", monthly, date(2026, 11, 3), date(2026, 11, 27)},
		{"on payday looks to the next", monthly, date(2026, 10, 28), date(2026, 11, 27)},
		{"day 31 in February is its last day", Schedule{Kind: Monthly, Day: 31}, date(2027, 2, 1), date(2027, 2, 28)},
		{"weekend carries the 1st back into the previous month", Schedule{Kind: Monthly, Day: 1, Weekend: WeekendBefore}, date(2026, 7, 30), date(2026, 7, 31)},
		{"weekend pushes to Monday", Schedule{Kind: Monthly, Day: 28, Weekend: WeekendAfter}, date(2026, 11, 3), date(2026, 11, 30)},
		{"last working day skips the weekend", Schedule{Kind: LastWorkingDay}, date(2026, 10, 3), date(2026, 10, 30)},
		{"fortnightly from an anchor", Schedule{Kind: EveryDays, Every: 14, Anchor: date(2026, 1, 2)}, date(2026, 11, 3), date(2026, 11, 6)},
		{"fortnightly before its anchor", Schedule{Kind: EveryDays, Every: 14, Anchor: date(2027, 1, 1)}, date(2026, 12, 10), date(2026, 12, 18)},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, ok := c.s.Next(c.day)
			if !ok || !got.Equal(c.want) {
				t.Errorf("Next(%s) = %s %v, want %s", c.day.Format(time.DateOnly), got.Format(time.DateOnly), ok, c.want.Format(time.DateOnly))
			}
		})
	}
}

func TestSchedule_IrregularHasNoNext(t *testing.T) {
	if _, ok := (Schedule{Kind: Irregular}).Next(date(2026, 11, 3)); ok {
		t.Error("irregular income has no due date")
	}
}

func assertDates(t *testing.T, got, want []time.Time) {
	t.Helper()
	if len(got) != len(want) {
		t.Fatalf("got %d dates %v, want %v", len(got), got, want)
	}
	for i := range want {
		if !got[i].Equal(want[i]) {
			t.Errorf("date %d = %s, want %s", i, got[i].Format(time.DateOnly), want[i].Format(time.DateOnly))
		}
	}
}
