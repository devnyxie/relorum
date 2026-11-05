package expenses

import (
	"slices"
	"sort"
	"time"

	"github.com/devnyxie/relorum/balance"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/scope"
)

const (
	replayMonths      = 3
	replayHorizonDays = 31
	replaySmoothDays  = 7
	// A day counts as payday when money in reaches this share of a typical
	// month's spending.
	paydayShareOfSpend = 0.25
	paydayLookbackDays = 120
	// Paydays this regular let the typical month speak; anything looser
	// falls back to the worst month.
	paydayGapSpreadDays = 10
	paydayMaxGapDays    = 35
	// How far a replayed month's start may move to sit at the same point in
	// the pay cycle as today, and how close that point must be.
	payCycleSlideDays     = 3
	payCycleToleranceDays = 3
	// Bills on a longer cadence than this can fall outside a one-month replay.
	rareBillMinIntervalDays = 45
	hoursPerDay             = 24
)

// rareBill is a tracked payment that comes less often than monthly, so a
// one-month replay can miss it.
type rareBill struct {
	LastSeen     time.Time
	IntervalDays int
	Amount       float64
}

// floor answers "if a typical recent month happened again starting from
// day, how low would the balance go?" - from day's balance, it replays the
// net money in and out of each of the last three months. The typical
// (middle) month speaks when pay is regular, the worst one when it isn't;
// rare bills due within the month come off on top. Months line up by
// calendar date, which keeps rent and bills in place, except where pay
// moved (a weekend pushing it a day or three), so the replay never starts on
// the other side of a payday than today. Using the current
// balance keeps an old one-off dip from pinning the answer for months, and
// replaying a whole month keeps it steady across payday. Smoothed over a
// week, since each day lines up a slightly different stretch of the past.
func (l dailyLedger) floor(day time.Time, bills []rareBill, typicalMonthSpend float64) (float64, bool) {
	lowest, found := 0.0, false
	for k := 0; k < replaySmoothDays; k++ {
		if v, ok := l.projectedLow(day.AddDate(0, 0, -k), bills, typicalMonthSpend); ok && (!found || v < lowest) {
			lowest, found = v, true
		}
	}
	return lowest, found
}

// dailyLedger is the balance history as each day's net money in or out.
type dailyLedger struct {
	days []time.Time // ascending, one per history point
	eod  []float64
	net  map[time.Time]float64
}

func newDailyLedger(history []balance.Point) dailyLedger {
	l := dailyLedger{net: make(map[time.Time]float64, len(history))}
	for i, p := range history {
		d := dayOf(p.Date)
		l.days = append(l.days, d)
		l.eod = append(l.eod, p.Balance)
		if i > 0 {
			// Net, not the change in Balance: a converted total also moves
			// with exchange rates, which isn't money in or out.
			l.net[d] = p.Net
		}
	}
	return l
}

func dayOf(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}

// balanceOn is the end-of-day balance known on day.
func (l dailyLedger) balanceOn(day time.Time) (float64, bool) {
	i := sort.Search(len(l.days), func(i int) bool { return l.days[i].After(day) })
	if i == 0 {
		return 0, false
	}
	return l.eod[i-1], true
}

// projectedLow uses only what was known on day.
func (l dailyLedger) projectedLow(day time.Time, bills []rareBill, typicalMonthSpend float64) (float64, bool) {
	day = dayOf(day)
	start, ok := l.balanceOn(day)
	if !ok {
		return 0, false
	}

	pays := l.paydays(day, typicalMonthSpend)
	regular := pays.regular(day)
	var lows []float64
	for m := 1; m <= replayMonths; m++ {
		from := day.AddDate(0, -m, 0)
		if from.Before(l.days[0]) {
			break
		}
		if regular {
			from = pays.alignCycle(from, day)
		}
		lows = append(lows, l.replayLow(start, from, day))
	}
	if len(lows) < 2 {
		return 0, false
	}

	slices.Sort(lows)
	base := lows[0]
	if regular {
		base = lows[len(lows)/2]
	}
	return base - billsDue(bills, day), true
}

// replayLow runs the month after from, as far as day knows, from start.
func (l dailyLedger) replayLow(start float64, from, day time.Time) float64 {
	bal, low := start, start
	for k := 1; k <= replayHorizonDays; k++ {
		past := from.AddDate(0, 0, k)
		if past.After(day) {
			break
		}
		bal += l.net[past]
		low = min(low, bal)
	}
	return low
}

// paydays are the days up to some day, ascending, when money in reached a
// payday's share of a typical month's spending.
type paydays []time.Time

func (l dailyLedger) paydays(day time.Time, typicalMonthSpend float64) paydays {
	if typicalMonthSpend <= 0 {
		return nil
	}
	var out paydays
	for _, d := range l.days {
		if !d.After(day) && l.net[d] >= paydayShareOfSpend*typicalMonthSpend {
			out = append(out, d)
		}
	}
	return out
}

// daysSince is how far d sits into its pay cycle; false before the first
// known payday.
func (p paydays) daysSince(d time.Time) (int, bool) {
	for i := len(p) - 1; i >= 0; i-- {
		if !p[i].After(d) {
			return int(d.Sub(p[i]).Hours() / hoursPerDay), true
		}
	}
	return 0, false
}

// alignCycle keeps from unless it sits at a different point in the pay
// cycle than day, then takes the nearest start that doesn't. Matching days
// since payday exactly would misplace rent instead: months differ in length.
func (p paydays) alignCycle(from, day time.Time) time.Time {
	today, ok := p.daysSince(day)
	if !ok {
		return from
	}
	for slide := 0; slide <= payCycleSlideDays; slide++ {
		for _, s := range []int{-slide, slide} {
			candidate := from.AddDate(0, 0, s)
			if then, ok := p.daysSince(candidate); ok && abs(today-then) <= payCycleToleranceDays {
				return candidate
			}
		}
	}
	return from
}

func abs(n int) int {
	if n < 0 {
		return -n
	}
	return n
}

func (p paydays) regular(day time.Time) bool {
	since := day.AddDate(0, 0, -paydayLookbackDays)
	var paydays []time.Time
	for _, d := range p {
		if d.After(since) {
			paydays = append(paydays, d)
		}
	}
	if len(paydays) < 3 {
		return false
	}
	shortest, longest := paydayMaxGapDays+1, 0
	for i := 1; i < len(paydays); i++ {
		gap := int(paydays[i].Sub(paydays[i-1]).Hours() / hoursPerDay)
		shortest, longest = min(shortest, gap), max(longest, gap)
	}
	return longest <= paydayMaxGapDays && longest-shortest <= paydayGapSpreadDays
}

// rareBills are the tracked payments that come less often than monthly, in
// the scope's currency. Only tracked ones: the recognizer's untracked
// suggestions at long cadences are mostly coincidental shop visits.
func (s *Service) rareBills(sc scope.Scope, rates *fx.Table, today time.Time) ([]rareBill, error) {
	rows, err := s.DB.Query(
		`SELECT last_seen, avg_interval_days, amount_mean, currency FROM payment_series
		 WHERE user_id = $1 AND status = 'tracked' AND direction = 'DBIT' AND avg_interval_days > $2`,
		sc.UserID, rareBillMinIntervalDays,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var bills []rareBill
	for rows.Next() {
		var lastSeen time.Time
		var interval, amount float64
		var currency string
		if err := rows.Scan(&lastSeen, &interval, &amount, &currency); err != nil {
			return nil, err
		}
		rate, ok := rates.Rate(currency, sc.Currency, today)
		if !ok {
			continue
		}
		bills = append(bills, rareBill{LastSeen: lastSeen, IntervalDays: int(interval + 0.5), Amount: amount * rate})
	}
	return bills, rows.Err()
}

// billsDue sums the rare bills expected in (day, day+horizon], stepping
// each bill's cadence from when it was last seen.
func billsDue(bills []rareBill, day time.Time) float64 {
	end := day.AddDate(0, 0, replayHorizonDays)
	total := 0.0
	for _, b := range bills {
		if b.IntervalDays <= 0 {
			continue
		}
		due := dayOf(b.LastSeen)
		for !due.After(day) {
			due = due.AddDate(0, 0, b.IntervalDays)
		}
		if !due.After(end) {
			total += b.Amount
		}
	}
	return total
}
