package fx

import (
	"testing"
	"time"

	"github.com/shopspring/decimal"
)

var testSources = []source{
	{id: "fixed", priority: 0, neverStale: true},
	{id: "ecb", priority: 1, maxStaleDays: 7},
	{id: "nbp_a", priority: 2, maxStaleDays: 7},
	{id: "nbp_b", priority: 3, maxStaleDays: 14},
}

func d(s string) time.Time {
	t, err := time.Parse(dateLayout, s)
	if err != nil {
		panic(err)
	}
	return t
}

func obs(source, base, quote, date, rate string) observation {
	return observation{source: source, base: base, quote: quote, date: d(date), rate: decimal.RequireFromString(rate)}
}

func rateOn(rows []dailyRate, day, currency string) (dailyRate, bool) {
	for _, r := range rows {
		if r.day.Equal(d(day)) && r.currency == currency {
			return r, true
		}
	}
	return dailyRate{}, false
}

func TestResolve(t *testing.T) {
	input := []observation{
		// Friday 2026-10-16, then nothing over the weekend.
		obs("ecb", "EUR", "PLN", "2026-10-16", "4.37"),
		obs("ecb", "EUR", "USD", "2026-10-16", "1.08"),
		obs("nbp_a", "EUR", "PLN", "2026-10-16", "4.36"),
		obs("nbp_a", "USD", "PLN", "2026-10-16", "4.00"),
		obs("nbp_a", "UAH", "PLN", "2026-10-16", "0.1"),
		// Table B on Wednesday borrows table A's EUR/PLN from that day.
		obs("nbp_a", "EUR", "PLN", "2026-10-14", "4.40"),
		obs("nbp_b", "RUB", "PLN", "2026-10-14", "0.044"),
		// A stale ECB-only rate.
		obs("ecb", "EUR", "TRY", "2026-10-01", "40"),
		// Euro adoption: historical rate, then the fixed one.
		obs("ecb", "EUR", "BGN", "2025-12-31", "1.9558"),
		obs("fixed", "EUR", "BGN", "2026-01-01", "1.95583"),
	}
	rows := resolve(testSources, input, d("2025-12-31"), d("2026-10-18"))

	cases := []struct {
		day, currency, perEUR, source, observed string
	}{
		{"2026-10-16", "PLN", "4.37", "ecb", "2026-10-16"},      // ECB beats NBP
		{"2026-10-18", "PLN", "4.37", "ecb", "2026-10-16"},      // weekend: as-of Friday
		{"2026-10-16", "UAH", "43.6", "nbp_a", "2026-10-16"},    // NBP cross, same table day
		{"2026-10-16", "RUB", "100", "nbp_b", "2026-10-14"},     // weekly table, A's EUR/PLN of that Wednesday
		{"2026-10-18", "EUR", "1", "fixed", "2026-10-18"},       // EUR by definition
		{"2025-12-31", "BGN", "1.9558", "ecb", "2025-12-31"},    // before adoption: market rate
		{"2026-06-01", "BGN", "1.95583", "fixed", "2026-01-01"}, // after: fixed, never stale
		{"2026-10-08", "TRY", "40", "ecb", "2026-10-01"},        // 7 days old: still fresh
	}
	for _, c := range cases {
		r, ok := rateOn(rows, c.day, c.currency)
		if !ok {
			t.Errorf("%s %s: no rate", c.day, c.currency)
			continue
		}
		if !r.perEUR.Equal(decimal.RequireFromString(c.perEUR)) || r.source != c.source || !r.observedOn.Equal(d(c.observed)) {
			t.Errorf("%s %s: got %s from %s (%s), want %s from %s (%s)", c.day, c.currency,
				r.perEUR, r.source, r.observedOn.Format(dateLayout), c.perEUR, c.source, c.observed)
		}
	}

	if _, ok := rateOn(rows, "2026-10-09", "TRY"); ok {
		t.Error("TRY 8 days after its last rate must be unavailable, not carried forward")
	}
	if _, ok := rateOn(rows, "2026-10-29", "RUB"); ok {
		t.Error("outside the requested range there must be no rows")
	}
	if _, ok := rateOn(rows, "2026-10-13", "RUB"); ok {
		t.Error("RUB before its first weekly table must be unavailable")
	}
}

// Table A's own cross needs EUR/PLN from the same table: a day without it
// yields no rate rather than mixing publication days.
func TestResolve_NBPCrossNeverMixesTableADays(t *testing.T) {
	input := []observation{
		obs("nbp_a", "EUR", "PLN", "2026-10-15", "4.36"),
		obs("nbp_a", "UAH", "PLN", "2026-10-16", "0.1"),
	}
	rows := resolve(testSources, input, d("2026-10-16"), d("2026-10-16"))
	if r, ok := rateOn(rows, "2026-10-16", "UAH"); ok {
		t.Errorf("UAH resolved to %s from a cross across two table days", r.perEUR)
	}
}

func TestLatestDateIsAheadOfEveryTimeZone(t *testing.T) {
	now := time.Date(2026, 10, 17, 11, 0, 0, 0, time.UTC)
	if got := latestDate(now); !got.Equal(d("2026-10-18")) {
		t.Errorf("latestDate(%v) = %v, want 2026-10-18 (UTC+14)", now, got)
	}
}

func TestNextSync(t *testing.T) {
	at := func(s string) time.Time {
		v, err := time.ParseInLocation("2006-01-02 15:04", s, cet)
		if err != nil {
			panic(err)
		}
		return v
	}
	cases := []struct{ now, want string }{
		{"2026-10-17 08:00", "2026-10-17 12:30"},
		{"2026-10-17 12:30", "2026-10-17 16:30"}, // exactly on a slot: the next one
		{"2026-10-17 17:00", "2026-10-17 18:00"},
		{"2026-10-17 23:59", "2026-10-18 12:30"},
		{"2026-10-24 19:00", "2026-10-25 12:30"}, // across the CEST→CET switch
	}
	for _, c := range cases {
		if got := nextSync(at(c.now)); !got.Equal(at(c.want)) {
			t.Errorf("nextSync(%s) = %s, want %s", c.now, got.In(cet).Format("2006-01-02 15:04"), c.want)
		}
	}
}
