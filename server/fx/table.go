package fx

import (
	"context"
	"sort"
	"time"
)

// Table is fx_daily for a span of days, loaded once so an aggregate can
// convert thousands of values without a query each. Floats, like the
// figures it feeds: these are display totals, rounded once at the end;
// Service.Rate and Convert stay exact for single amounts.
type Table struct {
	days   []time.Time                      // ascending
	perEUR map[string]map[time.Time]float64 // currency -> day -> units per EUR
}

// LoadTable covers currencies over [from, to].
func (s *Service) LoadTable(ctx context.Context, from, to time.Time, currencies []string) (*Table, error) {
	rows, err := s.DB.QueryContext(ctx,
		`SELECT day, currency, per_eur::float8 FROM fx_daily
		 WHERE day BETWEEN $1 AND $2 AND currency = ANY($3::text[])`,
		dateOf(from), dateOf(to), currencies,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	t := &Table{perEUR: map[string]map[time.Time]float64{}}
	seen := map[time.Time]bool{}
	for rows.Next() {
		var day time.Time
		var currency string
		var perEUR float64
		if err := rows.Scan(&day, &currency, &perEUR); err != nil {
			return nil, err
		}
		day = dateOf(day)
		if t.perEUR[currency] == nil {
			t.perEUR[currency] = map[time.Time]float64{}
		}
		t.perEUR[currency][day] = perEUR
		if !seen[day] {
			seen[day] = true
			t.days = append(t.days, day)
		}
	}
	sort.Slice(t.days, func(i, j int) bool { return t.days[i].Before(t.days[j]) })
	return t, rows.Err()
}

// Rate is how many units of to one unit of from is worth on day: that
// day's row, else the nearest one in the table - earlier (a day past the
// last row), or the first (a day before it) - else ok=false (a currency no
// source covers).
func (t *Table) Rate(from, to string, day time.Time) (float64, bool) {
	if from == to {
		return 1, true
	}
	f, okF := t.lookup(from, day)
	v, okT := t.lookup(to, day)
	if !okF || !okT {
		return 0, false
	}
	return v / f, true
}

// Covers reports whether currency converts at all in this table.
func (t *Table) Covers(currency string) bool {
	return currency == "EUR" || len(t.perEUR[currency]) > 0
}

func (t *Table) lookup(currency string, day time.Time) (float64, bool) {
	if currency == "EUR" {
		return 1, true
	}
	byDay := t.perEUR[currency]
	if len(byDay) == 0 {
		return 0, false
	}
	day = dateOf(day)
	if v, ok := byDay[day]; ok {
		return v, true
	}
	i := sort.Search(len(t.days), func(i int) bool { return t.days[i].After(day) }) - 1
	for ; i >= 0; i-- {
		if v, ok := byDay[t.days[i]]; ok {
			return v, true
		}
	}
	for _, d := range t.days {
		if v, ok := byDay[d]; ok {
			return v, true
		}
	}
	return 0, false
}

// NewTable builds a table from given rates, for tests in other packages.
func NewTable(perEUR map[string]map[time.Time]float64) *Table {
	t := &Table{perEUR: map[string]map[time.Time]float64{}}
	seen := map[time.Time]bool{}
	for c, byDay := range perEUR {
		t.perEUR[c] = map[time.Time]float64{}
		for d, v := range byDay {
			d = dateOf(d)
			t.perEUR[c][d] = v
			if !seen[d] {
				seen[d] = true
				t.days = append(t.days, d)
			}
		}
	}
	sort.Slice(t.days, func(i, j int) bool { return t.days[i].Before(t.days[j]) })
	return t
}
