package fx

import (
	"reflect"
	"testing"
	"time"
)

func days(from, to string) []time.Time {
	var out []time.Time
	for day := d(from); !day.After(d(to)); day = day.AddDate(0, 0, 1) {
		out = append(out, day)
	}
	return out
}

func TestPlanRanges(t *testing.T) {
	ecb := source{id: "ecb", maxStaleDays: 7}
	need, today := d("2025-11-01"), d("2026-12-12")
	cases := []struct {
		name   string
		stored []time.Time
		want   []dateRange
	}{
		{"nothing stored: everything", nil,
			[]dateRange{{need, today}}},
		{"up to date: only the refetch window", days("2025-11-01", "2026-12-11"),
			[]dateRange{{d("2026-12-02"), today}}},
		{"downtime past the window: everything since the last rate", days("2025-11-01", "2026-11-09"),
			[]dateRange{{d("2026-11-10"), today}}},
		{"a hole already sandwiched by a later refetch",
			append(days("2025-11-01", "2026-03-01"), days("2026-04-01", "2026-12-11")...),
			[]dateRange{{d("2026-03-02"), d("2026-03-31")}, {d("2026-12-02"), today}}},
		{"a hole within staleness is a holiday, not missing",
			append(days("2025-11-01", "2026-03-01"), days("2026-03-06", "2026-12-11")...),
			[]dateRange{{d("2026-12-02"), today}}},
		{"history starts late: head gap plus recent", days("2026-01-15", "2026-12-11"),
			[]dateRange{{need, d("2026-01-14")}, {d("2026-12-02"), today}}},
		{"a hole reaching the recent window: one range", days("2025-11-01", "2026-11-20"),
			[]dateRange{{d("2026-11-21"), today}}},
		{"a hole touching the window merges into it",
			append(days("2025-11-01", "2026-11-10"), days("2026-12-02", "2026-12-11")...),
			[]dateRange{{d("2026-11-11"), today}}},
	}
	for _, c := range cases {
		if got := planRanges(ecb, need, today, c.stored); !reflect.DeepEqual(got, c.want) {
			t.Errorf("%s: got %v, want %v", c.name, got, c.want)
		}
	}
}
