package flexible

import (
	"sort"
	"time"
)

type ScheduleKind string

const (
	Monthly        ScheduleKind = "monthly"
	LastWorkingDay ScheduleKind = "last_working_day"
	EveryDays      ScheduleKind = "every_days"
	Irregular      ScheduleKind = "irregular"
)

// WeekendRule is where pay due on a Saturday or Sunday lands.
type WeekendRule string

const (
	WeekendStays  WeekendRule = "stays"
	WeekendBefore WeekendRule = "friday_before"
	WeekendAfter  WeekendRule = "monday_after"
)

// Schedule is when an income is due, as the user described it.
type Schedule struct {
	Kind    ScheduleKind
	Day     int       // Monthly: day of month; past the month's end means its last day
	Every   int       // EveryDays: 7 weekly, 14 fortnightly
	Anchor  time.Time // EveryDays: any one pay date
	Weekend WeekendRule
}

// Next is the first due date after day; false for irregular income.
func (s Schedule) Next(day time.Time) (time.Time, bool) {
	day = DateOf(day)
	dates := s.Dates(day.AddDate(0, -1, 0), day.AddDate(0, 2, 0))
	i := sort.Search(len(dates), func(i int) bool { return dates[i].After(day) })
	if i == len(dates) {
		return time.Time{}, false
	}
	return dates[i], true
}

// Dates are the due dates in [from, to], ascending.
func (s Schedule) Dates(from, to time.Time) []time.Time {
	from, to = DateOf(from), DateOf(to)
	var out []time.Time
	add := func(d time.Time) {
		d = s.Weekend.apply(d)
		if !d.Before(from) && !d.After(to) {
			out = append(out, d)
		}
	}
	switch s.Kind {
	case Monthly, LastWorkingDay:
		// A month either side: a weekend can carry a date across the edge.
		for m := firstOfMonth(from).AddDate(0, -1, 0); !m.After(to.AddDate(0, 1, 0)); m = m.AddDate(0, 1, 0) {
			if s.Kind == Monthly {
				add(m.AddDate(0, 0, min(s.Day, daysIn(m))-1))
			} else {
				add(lastWorkingDay(m))
			}
		}
	case EveryDays:
		if s.Every <= 0 {
			return nil
		}
		d := DateOf(s.Anchor)
		steps := int(from.Sub(d).Hours()/24) / s.Every
		for d = d.AddDate(0, 0, (steps-1)*s.Every); !d.After(to.AddDate(0, 0, 3)); d = d.AddDate(0, 0, s.Every) {
			add(d)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Before(out[j]) })
	return out
}

func (w WeekendRule) apply(d time.Time) time.Time {
	switch {
	case w == WeekendBefore && d.Weekday() == time.Saturday:
		return d.AddDate(0, 0, -1)
	case w == WeekendBefore && d.Weekday() == time.Sunday:
		return d.AddDate(0, 0, -2)
	case w == WeekendAfter && d.Weekday() == time.Saturday:
		return d.AddDate(0, 0, 2)
	case w == WeekendAfter && d.Weekday() == time.Sunday:
		return d.AddDate(0, 0, 1)
	}
	return d
}

// DateOf is t's calendar date at UTC midnight, the form every day here takes.
func DateOf(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}

func firstOfMonth(d time.Time) time.Time {
	return time.Date(d.Year(), d.Month(), 1, 0, 0, 0, 0, time.UTC)
}

func daysIn(month time.Time) int {
	return firstOfMonth(month).AddDate(0, 1, -1).Day()
}

func lastWorkingDay(month time.Time) time.Time {
	d := firstOfMonth(month).AddDate(0, 1, -1)
	return WeekendBefore.apply(d)
}
