package fx

import (
	"sort"
	"time"

	"github.com/shopspring/decimal"
)

// source is one fx_sources row as resolve needs it, best first by priority.
type source struct {
	id           string
	priority     int
	maxStaleDays int  // ignored when neverStale
	neverStale   bool // legally fixed rates
}

// dailyRate is one fx_daily row.
type dailyRate struct {
	day        time.Time
	currency   string
	perEUR     decimal.Decimal
	source     string
	observedOn time.Time
}

type point struct {
	date   time.Time
	perEUR decimal.Decimal
}

const perEURPlaces = 10

// The longest an NBP table B may borrow table A's EUR/PLN from (B lands on
// Wednesdays; A is daily, so this only bridges holidays).
const nbpCrossLookbackDays = 7

// resolve turns published observations into one rate per currency per day
// in [from, to]: for each, the best-priority source whose latest
// observation on or before that day is still fresh. A cross rate is only
// ever built inside one source on one publication date (NBP: EUR/PLN and
// X/PLN from the same table day). EUR is 1 by definition.
func resolve(sources []source, obs []observation, from, to time.Time) []dailyRate {
	series := seriesBySource(obs)
	ordered := append([]source(nil), sources...)
	sort.Slice(ordered, func(i, j int) bool { return ordered[i].priority < ordered[j].priority })

	currencies := map[string]bool{}
	for _, bySource := range series {
		for c := range bySource {
			currencies[c] = true
		}
	}
	delete(currencies, "EUR")

	var out []dailyRate
	for day := from; !day.After(to); day = day.AddDate(0, 0, 1) {
		out = append(out, dailyRate{day: day, currency: "EUR", perEUR: decimal.NewFromInt(1), source: "fixed", observedOn: day})
		for c := range currencies {
			for _, s := range ordered {
				p, ok := asOf(series[s.id][c], day)
				if !ok || (!s.neverStale && daysBetween(p.date, day) > s.maxStaleDays) {
					continue
				}
				out = append(out, dailyRate{day: day, currency: c, perEUR: p.perEUR, source: s.id, observedOn: p.date})
				break
			}
		}
	}
	return out
}

// seriesBySource expresses every observation as units per 1 EUR, per
// source and currency, sorted by date.
func seriesBySource(obs []observation) map[string]map[string][]point {
	out := map[string]map[string][]point{}
	add := func(src, cur string, p point) {
		if out[src] == nil {
			out[src] = map[string][]point{}
		}
		out[src][cur] = append(out[src][cur], p)
	}

	// NBP quotes X in PLN; EUR/PLN from table A is the bridge to EUR.
	eurPLN := map[time.Time]decimal.Decimal{}
	var eurPLNDates []time.Time
	for _, o := range obs {
		if o.source == "nbp_a" && o.base == "EUR" && o.quote == "PLN" {
			eurPLN[o.date] = o.rate
			eurPLNDates = append(eurPLNDates, o.date)
		}
	}
	sort.Slice(eurPLNDates, func(i, j int) bool { return eurPLNDates[i].Before(eurPLNDates[j]) })
	bridge := func(date time.Time, sameDayOnly bool) (decimal.Decimal, bool) {
		if r, ok := eurPLN[date]; ok {
			return r, true
		}
		if sameDayOnly {
			return decimal.Decimal{}, false
		}
		i := sort.Search(len(eurPLNDates), func(i int) bool { return eurPLNDates[i].After(date) }) - 1
		if i < 0 || daysBetween(eurPLNDates[i], date) > nbpCrossLookbackDays {
			return decimal.Decimal{}, false
		}
		return eurPLN[eurPLNDates[i]], true
	}

	for _, o := range obs {
		switch {
		case o.base == "EUR":
			// Units of quote per EUR: ECB, fixed, and NBP's own EUR/PLN.
			add(o.source, o.quote, point{o.date, o.rate})
		case o.quote == "PLN" && (o.source == "nbp_a" || o.source == "nbp_b"):
			r, ok := bridge(o.date, o.source == "nbp_a")
			if !ok {
				continue
			}
			add(o.source, o.base, point{o.date, r.DivRound(o.rate, perEURPlaces)})
		}
	}
	for _, bySource := range out {
		for c := range bySource {
			sort.Slice(bySource[c], func(i, j int) bool { return bySource[c][i].date.Before(bySource[c][j].date) })
		}
	}
	return out
}

func asOf(points []point, day time.Time) (point, bool) {
	i := sort.Search(len(points), func(i int) bool { return points[i].date.After(day) }) - 1
	if i < 0 {
		return point{}, false
	}
	return points[i], true
}

func daysBetween(a, b time.Time) int {
	return int(b.Sub(a).Hours() / 24)
}
