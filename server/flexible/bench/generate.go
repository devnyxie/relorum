package bench

import (
	"math"
	"math/rand"
	"sort"
	"time"

	"github.com/devnyxie/relorum/flexible"
)

// builder assembles a synthetic account. Everything random comes from one
// seeded source, so a scenario is the same on every run.
type builder struct {
	r        *rand.Rand
	from, to time.Time
	txns     []flexible.Txn
	setup    flexible.Setup
}

func newBuilder(seed int64, from time.Time, months int) *builder {
	return &builder{r: rand.New(rand.NewSource(seed)), from: from, to: from.AddDate(0, months, -1)}
}

func (b *builder) add(t flexible.Txn) {
	if !t.Date.Before(b.from) && !t.Date.After(b.to) {
		b.txns = append(b.txns, t)
	}
}

// pay is income due on a schedule.
type pay struct {
	ID       string
	Schedule flexible.Schedule
	Amount   float64
	// From and To limit it to a stretch of the history; zero means all.
	From, To time.Time
	// LateChance of each payment arriving 1–3 days after it's due.
	LateChance float64
	// Unstated keeps it out of the setup: the user never described it, or
	// described it before it changed.
	Unstated bool
}

func (b *builder) pay(p pay) {
	from, to := b.span(p.From, p.To)
	for _, d := range p.Schedule.Dates(from, to) {
		if b.r.Float64() < p.LateChance {
			d = d.AddDate(0, 0, 1+b.r.Intn(3))
		}
		b.add(flexible.Txn{Date: d, Amount: p.Amount * (1 + 0.02*b.r.NormFloat64()), Income: p.ID})
	}
	if !p.Unstated {
		b.state(p.ID, p.Schedule)
	}
}

func (b *builder) state(id string, s flexible.Schedule) {
	b.setup.Income = append(b.setup.Income, flexible.Income{ID: id, Schedule: s})
}

// freelance is income with no schedule: gaps and amounts vary.
func (b *builder) freelance(id string, minGap, maxGap int, minAmount, maxAmount float64) {
	for d := b.from.AddDate(0, 0, b.r.Intn(minGap)); !d.After(b.to); d = d.AddDate(0, 0, minGap+b.r.Intn(maxGap-minGap+1)) {
		b.add(flexible.Txn{Date: d, Amount: minAmount + b.r.Float64()*(maxAmount-minAmount), Income: id})
	}
	b.state(id, flexible.Schedule{Kind: flexible.Irregular})
}

// bill is a payment due on a day of the month, every EveryMonths months.
type bill struct {
	ID          string
	Day         int
	Amount      float64
	EveryMonths int // 0 means monthly
	// Drift moves each payment up to this many days either way.
	Drift int
	// Vary is how much the amount varies, as a share (utilities).
	Vary     float64
	From, To time.Time
}

func (b *builder) bill(x bill) {
	from, to := b.span(x.From, x.To)
	every := max(x.EveryMonths, 1)
	for m := firstOfMonth(from); !m.After(to); m = m.AddDate(0, every, 0) {
		d := m.AddDate(0, 0, min(x.Day, daysIn(m))-1)
		if x.Drift > 0 {
			d = d.AddDate(0, 0, b.r.Intn(2*x.Drift+1)-x.Drift)
		}
		if d.Before(from) || d.After(to) {
			continue
		}
		b.add(flexible.Txn{Date: d, Amount: -x.Amount * (1 + x.Vary*b.r.NormFloat64()), Bill: x.ID})
	}
}

// spending is everyday money out averaging daily a day: busier weekends,
// a few bigger buys and the odd refund.
func (b *builder) spending(daily float64, from, to time.Time) {
	from, to = b.span(from, to)
	for d := from; !d.After(to); d = d.AddDate(0, 0, 1) {
		day := daily * 0.9 * math.Exp(0.5*b.r.NormFloat64()-0.125)
		if wd := d.Weekday(); wd == time.Saturday || wd == time.Sunday {
			day *= 1.3
		}
		if b.r.Float64() < 0.03 {
			day += daily * (3 + 5*b.r.Float64())
		}
		n := 1 + b.r.Intn(3)
		for range n {
			b.add(flexible.Txn{Date: d, Amount: -math.Round(day/float64(n)*100) / 100})
		}
		if b.r.Float64() < 0.02 {
			b.add(flexible.Txn{Date: d, Amount: 20 + 180*b.r.Float64()})
		}
	}
}

func (b *builder) once(d time.Time, amount float64) { b.add(flexible.Txn{Date: d, Amount: amount}) }

func (b *builder) span(from, to time.Time) (time.Time, time.Time) {
	if from.IsZero() || from.Before(b.from) {
		from = b.from
	}
	if to.IsZero() || to.After(b.to) {
		to = b.to
	}
	return from, to
}

// day is the n-th day of the history.
func (b *builder) day(n int) time.Time { return b.from.AddDate(0, 0, n) }

func (b *builder) scenario(name string, open float64) Scenario {
	sort.SliceStable(b.txns, func(i, j int) bool { return b.txns[i].Date.Before(b.txns[j].Date) })
	return Scenario{Name: name, Open: open, Txns: b.txns, Setup: b.setup}
}

func firstOfMonth(d time.Time) time.Time {
	return time.Date(d.Year(), d.Month(), 1, 0, 0, 0, 0, time.UTC)
}
func daysIn(m time.Time) int { return firstOfMonth(m).AddDate(0, 1, -1).Day() }
