package flexible

import (
	"math"
	"slices"
	"time"

	"github.com/devnyxie/relorum/wallet"
)

const (
	// minHistoryDays before everyday spending has a usable rate.
	minHistoryDays = 7
	rateWindowDays = 56
	// spendMarginSpreads: how many of a day's typical spread, scaled to the
	// days ahead, to allow beyond average spending.
	spendMarginSpreads = 1.0
	// oneOffShare: a single everyday payment bigger than this share of a
	// month's everyday spending is a one-off, not part of the rate.
	oneOffShare = 0.4
	// payMatchDays: money in this close to a due date is that date's pay.
	payMatchDays = 5
	// latePayDays: pay this overdue is still expected; later than that it
	// was missed and the next due date counts.
	latePayDays = 3
	// maxHorizonDays caps the projection, and is all of it for income with
	// no schedule.
	maxHorizonDays = 45
	// irregularMinWaitDays: income with no schedule is never expected
	// sooner than this after its last payment.
	irregularMinWaitDays = 30
	// irregularWaitMargin over the longest gap seen: the next can always
	// run longer.
	irregularWaitMargin = 1.25
	// monthlyBillDays: a bill whose gaps average at least this long repeats
	// by calendar month, which keeps it on its day across month lengths.
	monthlyBillDays = 26
)

// Projection is the projected low and what it's made of, so the app can
// show its working.
type Projection struct {
	Low float64
	// NextPay is when the main income is next expected; zero when it isn't
	// within the horizon.
	NextPay time.Time
	// Bills are the bill payments expected before then, soonest first.
	Bills []DueBill
	// DailyRate is everyday spending a day; Days how many days it's spent
	// over (tomorrow up to the day before NextPay).
	DailyRate float64
	Days      int
}

type DueBill struct {
	ID     string
	Amount float64 // positive: money out
	Due    time.Time
	// Untracked: found from its charges, not from a tracked item.
	Untracked bool
}

// Project is the projected low; see Explain.
func Project(k Known) (float64, bool) {
	p, ok := Explain(k)
	return p.Low, ok
}

// Explain projects the balance: from today's, money goes out as everyday
// spending at its recent daily rate and as each bill - tracked, or a
// series that charges like one - falls due again, and other income comes in on schedule, up to the day the main
// income next arrives. Whether a bill or pay already came this cycle is
// read from its own payments, never from the calendar, so neither moving a
// day or two changes the answer. Needs the income from the user's setup.
func Explain(k Known) (Projection, bool) {
	k, untracked := labelUntrackedBills(k)
	main, ok := mainIncome(k)
	if !ok {
		return Projection{}, false
	}
	spend, ok := everydaySpending(k)
	if !ok {
		return Projection{}, false
	}
	today := DateOf(k.Today)
	end := today.AddDate(0, 0, maxHorizonDays)
	next, ok := nextArrival(main, k)
	if main.Schedule.Kind == Irregular {
		next, ok = longestWait(main.ID, k)
	}
	p := Projection{DailyRate: spend.rate}
	if ok && next.Before(end) {
		end, p.NextPay = next, next
	}

	moves := map[time.Time]float64{}
	for _, b := range bills(k) {
		for _, d := range b.dueBefore(today, end) {
			moves[d] -= b.amount
			p.Bills = append(p.Bills, DueBill{ID: b.id, Amount: b.amount, Due: d, Untracked: untracked[b.id]})
		}
	}
	slices.SortStableFunc(p.Bills, func(a, b DueBill) int { return a.Due.Compare(b.Due) })
	for _, inc := range k.Setup.Income {
		if inc.ID == main.ID {
			continue
		}
		amount, ok := typicalReceipt(inc.ID, k)
		if !ok {
			continue
		}
		for _, d := range arrivals(inc, k, end) {
			moves[d] += amount
		}
	}

	bal, low := k.Balance, k.Balance
	for d := today.AddDate(0, 0, 1); d.Before(end); d = d.AddDate(0, 0, 1) {
		p.Days++
		bal += moves[d] - spend.rate
		low = math.Min(low, bal-spend.margin(p.Days))
	}
	p.Low = low
	return p, true
}

// mainIncome is the setup's income that has brought in the most so far,
// the first one listed before any has arrived.
func mainIncome(k Known) (Income, bool) {
	if len(k.Setup.Income) == 0 {
		return Income{}, false
	}
	totals := map[string]float64{}
	for _, t := range k.Txns {
		if t.Income != "" {
			totals[t.Income] += t.Amount
		}
	}
	main := k.Setup.Income[0]
	for _, inc := range k.Setup.Income[1:] {
		if totals[inc.ID] > totals[main.ID] {
			main = inc
		}
	}
	return main, true
}

// arrivals are when inc is still expected, from tomorrow up to end: each
// due date its pay hasn't come for yet, as late as its recent pay has been.
// Pay that no longer lands near its due dates means the setup is out of
// date; until the user updates it, the next pay is expected a month after
// the last.
func arrivals(inc Income, k Known, end time.Time) []time.Time {
	if inc.Schedule.Kind == Irregular {
		return nil
	}
	today := DateOf(k.Today)
	received := receipts(inc.ID, k)
	dues := inc.Schedule.Dates(today.AddDate(0, 0, -100), end)
	paid := make([]bool, len(dues))
	late := 0
	for n, r := range received {
		i, ok := nearest(dues, r, payMatchDays)
		if !ok {
			continue
		}
		paid[i] = true
		if n >= len(received)-6 {
			late = max(late, int(r.Sub(dues[i]).Hours()/24))
		}
	}
	if n := len(received); n > 0 {
		if _, onSchedule := nearest(dues, received[n-1], payMatchDays); !onSchedule {
			return expectedAfter(received[n-1], today, end)
		}
	}
	var out []time.Time
	for i, due := range dues {
		expected := due.AddDate(0, 0, late)
		switch {
		case paid[i]:
		case expected.After(today):
			if expected.Before(end) {
				out = append(out, expected)
			}
		case today.Sub(expected).Hours()/24 <= latePayDays:
			out = append(out, today.AddDate(0, 0, 1))
		}
	}
	return out
}

// expectedAfter is pay a month after the last, for when the setup no
// longer describes it.
func expectedAfter(last, today, end time.Time) []time.Time {
	next := last.AddDate(0, 1, 0)
	if !next.After(today) {
		next = today.AddDate(0, 0, 1)
	}
	if !next.Before(end) {
		return nil
	}
	return []time.Time{next}
}

func receipts(id string, k Known) []time.Time {
	var out []time.Time
	for _, t := range k.Txns {
		if t.Income == id {
			out = append(out, DateOf(t.Date))
		}
	}
	return out
}

func nextArrival(inc Income, k Known) (time.Time, bool) {
	a := arrivals(inc, k, DateOf(k.Today).AddDate(0, 0, maxHorizonDays))
	if len(a) == 0 {
		return time.Time{}, false
	}
	return a[0], true
}

// longestWait is when income with no schedule will have come at the
// latest: the longest gap between its payments so far plus a margin, a
// month at least, after the last one. False before any payment, or once
// that's passed with nothing.
func longestWait(id string, k Known) (time.Time, bool) {
	got := receipts(id, k)
	if len(got) == 0 {
		return time.Time{}, false
	}
	gap := 0.0
	for i := 1; i < len(got); i++ {
		gap = math.Max(gap, got[i].Sub(got[i-1]).Hours()/24)
	}
	wait := math.Max(irregularMinWaitDays, gap*irregularWaitMargin)
	next := got[len(got)-1].AddDate(0, 0, int(math.Ceil(wait)))
	return next, next.After(DateOf(k.Today))
}

// nearest is the index of the due date closest to d, within days.
func nearest(dues []time.Time, d time.Time, days int) (int, bool) {
	best, gap := -1, float64(days)+0.5
	for i, due := range dues {
		if g := math.Abs(d.Sub(due).Hours() / 24); g < gap {
			best, gap = i, g
		}
	}
	return best, best >= 0
}

func typicalReceipt(id string, k Known) (float64, bool) {
	var got []float64
	for _, t := range k.Txns {
		if t.Income == id {
			got = append(got, t.Amount)
		}
	}
	if len(got) == 0 {
		return 0, false
	}
	return median(got[max(0, len(got)-3):]), true
}

type bill struct {
	id     string
	last   time.Time
	months int // repeats by calendar month when > 0
	days   int // otherwise every this many days
	amount float64
	out    *Out
}

// bills are the tracked bills as each one's own payments describe it. With
// one payment so far, the interval the user set says how often it repeats,
// monthly when they set none. One with no payment yet is left out: nothing
// says what it costs.
func bills(k Known) []bill {
	stated := map[string]BillSetup{}
	for _, b := range k.Setup.Bills {
		stated[b.ID] = b
	}
	paid := map[string][]Txn{}
	var order []string
	for _, t := range k.Txns {
		if t.Bill == "" {
			continue
		}
		if _, ok := paid[t.Bill]; !ok {
			order = append(order, t.Bill)
		}
		paid[t.Bill] = append(paid[t.Bill], t)
	}
	out := make([]bill, 0, len(order))
	for _, id := range order {
		ts := paid[id]
		var amounts, gaps []float64
		for _, t := range ts[max(0, len(ts)-3):] {
			amounts = append(amounts, -t.Amount)
		}
		for i := 1; i < len(ts); i++ {
			gaps = append(gaps, ts[i].Date.Sub(ts[i-1].Date).Hours()/24)
		}
		b := bill{id: id, last: DateOf(ts[len(ts)-1].Date), amount: median(amounts), out: stated[id].Out}
		switch {
		case len(gaps) > 0:
			b.repeatEvery(median(gaps))
		case stated[id].IntervalDays > 0:
			b.repeatEvery(float64(stated[id].IntervalDays))
		default:
			b.months = 1
		}
		out = append(out, b)
	}
	return out
}

func (b *bill) repeatEvery(days float64) {
	if days < monthlyBillDays {
		b.days = max(1, int(math.Round(days)))
		return
	}
	b.months = max(1, int(math.Round(days/30.44)))
}

func (b bill) after(d time.Time) time.Time {
	if b.months > 0 {
		return d.AddDate(0, b.months, 0)
	}
	return d.AddDate(0, 0, b.days)
}

func (b bill) cycleDays() float64 {
	if b.months > 0 {
		return 30.44 * float64(b.months)
	}
	return float64(b.days)
}

// dueBefore are the bill's due dates from tomorrow up to end. A bill
// running a little late is still owed, tomorrow; one overdue by more than
// half its cycle has most likely stopped. Nothing is due while it's out; it
// is again the day it comes back.
func (b bill) dueBefore(today, end time.Time) []time.Time {
	var out []time.Time
	for due := b.after(b.last); due.Before(end); due = b.after(due) {
		if b.out != nil && !due.Before(b.out.From) && (b.out.Until.IsZero() || due.Before(b.out.Until)) {
			if b.out.Until.IsZero() {
				break
			}
			due = b.out.Until
			if !due.Before(end) {
				break
			}
		}
		if !due.After(today) {
			if today.Sub(due).Hours()/24 > b.cycleDays()/2 {
				continue
			}
			due = today.AddDate(0, 0, 1)
			if !due.Before(end) {
				break
			}
		}
		out = append(out, due)
	}
	return out
}

// spending is everyday money out: how much a day on average, and how much
// a day's total typically strays from that.
type spending struct {
	rate, spread float64
}

// margin is how much more than the average n days of spending can
// plausibly come to. Days stray independently, so it grows with √n.
func (s spending) margin(n int) float64 {
	return spendMarginSpreads * s.spread * math.Sqrt(float64(n))
}

// everydaySpending is measured over the recent weeks, leaving out
// one-offs: they don't repeat, so they belong in neither the rate nor the
// spread. Money moved counts only as far as settle says it was spent.
func everydaySpending(k Known) (spending, bool) {
	if len(k.Txns) == 0 {
		return spending{}, false
	}
	today := DateOf(k.Today)
	from := today.AddDate(0, 0, -rateWindowDays)
	if first := DateOf(k.Txns[0].Date); first.After(from) {
		from = first.AddDate(0, 0, -1)
	}
	days := int(today.Sub(from).Hours() / 24)
	if days < minHistoryDays {
		return spending{}, false
	}
	var everyday, moved []Txn
	total := 0.0
	for _, t := range k.Txns {
		if t.Income != "" || t.Bill != "" || t.Wish || !t.Date.After(from) || t.Date.After(today) {
			continue
		}
		if t.Move != wallet.NotMoved {
			moved = append(moved, t)
			continue
		}
		everyday = append(everyday, t)
		total -= t.Amount
	}
	monthly := total / float64(days) * 30.44
	everyday = append(everyday, settle(moved, monthly)...)
	oneOff := oneOffShare * monthly
	perDay := make([]float64, days)
	for _, t := range everyday {
		if math.Abs(t.Amount) <= oneOff {
			perDay[int(DateOf(t.Date).Sub(from).Hours()/24)-1] -= t.Amount
		}
	}
	mean := 0.0
	for _, v := range perDay {
		mean += v
	}
	mean /= float64(days)
	variance := 0.0
	for _, v := range perDay {
		variance += (v - mean) * (v - mean)
	}
	return spending{rate: math.Max(0, mean), spread: math.Sqrt(variance / float64(days-1))}, true
}

func median(v []float64) float64 {
	s := slices.Clone(v)
	slices.Sort(s)
	n := len(s)
	if n%2 == 1 {
		return s[n/2]
	}
	return (s[n/2-1] + s[n/2]) / 2
}
