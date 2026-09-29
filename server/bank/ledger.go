package bank

import (
	"sort"
	"time"
)

// touchedDays collects the booking dates an ingest run wrote to, so the
// ledger order (balance.Resequence) is recomputed only for those days.
type touchedDays map[time.Time]struct{}

func (d touchedDays) add(bookingDate string) {
	if t, err := time.Parse("2006-01-02", bookingDate); err == nil {
		d[t] = struct{}{}
	}
}

func (d touchedDays) dates() []time.Time {
	out := make([]time.Time, 0, len(d))
	for t := range d {
		out = append(out, t)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Before(out[j]) })
	return out
}
