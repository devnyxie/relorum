package bench

import (
	"fmt"
	"hash/fnv"
	"time"

	fx "github.com/devnyxie/relorum/flexible"
	"github.com/devnyxie/relorum/wallet"
)

const (
	catalogueMonths = 8
	catalogueSeeds  = 3
)

var catalogueStart = time.Date(2025, 3, 1, 0, 0, 0, 0, time.UTC)

// shape is one kind of account. Each is the sort of history that broke an
// earlier Flexible (the replay and safe-to-spend models)
// or that real users have: build fills the builder and returns the opening
// balance.
type shape struct {
	name  string
	build func(b *builder) float64
}

// Catalogue is every shape, each built with several seeds.
func Catalogue() []Scenario {
	var out []Scenario
	for _, s := range shapes {
		for seed := int64(1); seed <= catalogueSeeds; seed++ {
			b := newBuilder(seedFor(s.name, seed), catalogueStart, catalogueMonths)
			open := s.build(b)
			out = append(out, b.scenario(fmt.Sprintf("%s#%d", s.name, seed), open))
		}
	}
	return out
}

func monthly(day int) fx.Schedule {
	return fx.Schedule{Kind: fx.Monthly, Day: day, Weekend: fx.WeekendBefore}
}

// subscriptions are the small fixed bills most accounts carry.
func subscriptions(b *builder) {
	b.bill(bill{ID: "streaming", Day: 7, Amount: 49})
	b.bill(bill{ID: "music", Day: 12, Amount: 27})
	b.bill(bill{ID: "phone", Day: 21, Amount: 60, Drift: 1})
}

var shapes = []shape{
	{"fixed-day pay", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(10), Amount: 9000})
		b.bill(bill{ID: "rent", Day: 15, Amount: 3000})
		subscriptions(b)
		b.spending(150, time.Time{}, time.Time{})
		return 4000
	}},
	{"pay on the 28th, rent drifts a day", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(28), Amount: 8800})
		b.bill(bill{ID: "rent", Day: 4, Amount: 3455, Drift: 1})
		b.bill(bill{ID: "loan", Day: 4, Amount: 1160, Drift: 2})
		subscriptions(b)
		b.spending(140, time.Time{}, time.Time{})
		return 2000
	}},
	{"last working day pay", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: fx.Schedule{Kind: fx.LastWorkingDay}, Amount: 7500})
		b.bill(bill{ID: "rent", Day: 1, Amount: 2800, Drift: 1})
		subscriptions(b)
		b.spending(130, time.Time{}, time.Time{})
		return 3000
	}},
	{"fortnightly pay, monthly bills", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: fx.Schedule{Kind: fx.EveryDays, Every: 14, Anchor: b.day(4)}, Amount: 4200})
		b.bill(bill{ID: "rent", Day: 1, Amount: 2500})
		b.bill(bill{ID: "utilities", Day: 18, Amount: 300, Vary: 0.2, Drift: 2})
		subscriptions(b)
		b.spending(140, time.Time{}, time.Time{})
		return 2500
	}},
	{"weekly pay", func(b *builder) float64 {
		b.pay(pay{ID: "wages", Schedule: fx.Schedule{Kind: fx.EveryDays, Every: 7, Anchor: b.day(6)}, Amount: 1900})
		b.bill(bill{ID: "rent", Day: 5, Amount: 2200})
		subscriptions(b)
		b.spending(120, time.Time{}, time.Time{})
		return 1500
	}},
	{"bills drift several days", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(25), Amount: 9000})
		b.bill(bill{ID: "rent", Day: 1, Amount: 3200, Drift: 3})
		b.bill(bill{ID: "loan", Day: 10, Amount: 900, Drift: 3})
		b.bill(bill{ID: "utilities", Day: 20, Amount: 350, Vary: 0.3, Drift: 4})
		subscriptions(b)
		b.spending(150, time.Time{}, time.Time{})
		return 3000
	}},
	{"pay often late", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(10), Amount: 9000, LateChance: 0.4})
		b.bill(bill{ID: "rent", Day: 12, Amount: 3000})
		subscriptions(b)
		b.spending(150, time.Time{}, time.Time{})
		return 3000
	}},
	{"pay rise", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(10), Amount: 7000, To: b.day(120)})
		b.pay(pay{ID: "salary", Schedule: monthly(10), Amount: 9500, From: b.day(121), Unstated: true})
		b.bill(bill{ID: "rent", Day: 15, Amount: 3000})
		subscriptions(b)
		b.spending(150, time.Time{}, time.Time{})
		return 3000
	}},
	{"big one-off purchases", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(10), Amount: 9000})
		b.bill(bill{ID: "rent", Day: 15, Amount: 3000})
		subscriptions(b)
		b.spending(150, time.Time{}, time.Time{})
		b.once(b.day(95), -6000)
		b.once(b.day(170), -2500)
		return 4000
	}},
	{"declining balance", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(10), Amount: 6000})
		b.bill(bill{ID: "rent", Day: 15, Amount: 2500})
		subscriptions(b)
		b.spending(150, time.Time{}, time.Time{})
		return 15000
	}},
	{"two incomes", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(28), Amount: 7000})
		b.pay(pay{ID: "side", Schedule: fx.Schedule{Kind: fx.EveryDays, Every: 14, Anchor: b.day(9)}, Amount: 900})
		b.bill(bill{ID: "rent", Day: 3, Amount: 3000, Drift: 1})
		subscriptions(b)
		b.spending(150, time.Time{}, time.Time{})
		return 2500
	}},
	{"freelancer", func(b *builder) float64 {
		b.freelance("clients", 18, 45, 6000, 14000)
		b.bill(bill{ID: "rent", Day: 1, Amount: 2800})
		subscriptions(b)
		b.spending(140, time.Time{}, time.Time{})
		return 8000
	}},
	{"quarterly and half-yearly bills", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(10), Amount: 9000})
		b.bill(bill{ID: "rent", Day: 15, Amount: 3000})
		b.bill(bill{ID: "insurance", Day: 20, Amount: 1800, EveryMonths: 3})
		b.bill(bill{ID: "car tax", Day: 7, Amount: 2400, EveryMonths: 6, From: b.day(30)})
		subscriptions(b)
		b.spending(150, time.Time{}, time.Time{})
		return 4000
	}},
	{"tight budget", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(10), Amount: 5200})
		b.bill(bill{ID: "rent", Day: 12, Amount: 2600})
		subscriptions(b)
		b.spending(80, time.Time{}, time.Time{})
		return 800
	}},
	{"payday moved, setup not updated", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(10), Amount: 9000, To: b.day(130)})
		b.pay(pay{ID: "salary", Schedule: monthly(25), Amount: 9000, From: b.day(131), Unstated: true})
		b.bill(bill{ID: "rent", Day: 15, Amount: 3000})
		subscriptions(b)
		b.spending(150, time.Time{}, time.Time{})
		return 3000
	}},
	{"new bill starts", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(10), Amount: 9000})
		b.bill(bill{ID: "rent", Day: 15, Amount: 3000})
		b.bill(bill{ID: "car loan", Day: 20, Amount: 1400, From: b.day(110)})
		subscriptions(b)
		b.spending(150, time.Time{}, time.Time{})
		return 3000
	}},
	// What the app can't see: payments nobody tracked, money moved by
	// choice, cash. Most users track few bills or none.
	{"untracked loan after payday", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(28), Amount: 8800})
		b.bill(bill{ID: "rent", Day: 4, Amount: 3455, Drift: 1})
		b.bill(bill{ID: "loan", Day: 5, Amount: 1160, Drift: 2, Untracked: true})
		subscriptions(b)
		b.spending(100, time.Time{}, time.Time{})
		return 2000
	}},
	{"no tracked bills", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(10), Amount: 9000})
		b.bill(bill{ID: "rent", Day: 15, Amount: 3000, Untracked: true})
		b.bill(bill{ID: "streaming", Day: 7, Amount: 49, Untracked: true})
		b.bill(bill{ID: "phone", Day: 21, Amount: 60, Drift: 1, Untracked: true})
		b.spending(150, time.Time{}, time.Time{})
		return 3000
	}},
	{"weekly pay, untracked rent", func(b *builder) float64 {
		b.pay(pay{ID: "wages", Schedule: fx.Schedule{Kind: fx.EveryDays, Every: 7, Anchor: b.day(6)}, Amount: 1900})
		b.bill(bill{ID: "rent", Day: 5, Amount: 2200, Untracked: true})
		subscriptions(b)
		b.spending(120, time.Time{}, time.Time{})
		return 1500
	}},
	{"family transfers", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(28), Amount: 8000})
		b.bill(bill{ID: "rent", Day: 4, Amount: 3000, Drift: 1})
		subscriptions(b)
		b.spending(110, time.Time{}, time.Time{})
		b.every(20, 50, func(d time.Time) { b.move(d, -1000, wallet.Transfer, "family", true) })
		// Cash paid in and passed straight on.
		b.move(b.day(150), 3050, wallet.Cash, "", false)
		b.move(b.day(150), -1000, wallet.Transfer, "brother", true)
		b.move(b.day(150), -1000, wallet.Transfer, "sister", true)
		return 3000
	}},
	{"refunds and reimbursements", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(10), Amount: 9000})
		b.bill(bill{ID: "rent", Day: 15, Amount: 3000})
		subscriptions(b)
		b.spending(150, time.Time{}, time.Time{})
		b.every(14, 35, func(d time.Time) {
			v := b.between(400, 900)
			b.plain(d, -v)
			b.plain(d.AddDate(0, 0, 1+b.r.Intn(5)), v)
		})
		b.every(25, 45, func(d time.Time) { b.plain(d, b.between(300, 700)) })
		return 3000
	}},
	{"cash withdrawals", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(10), Amount: 7000})
		b.bill(bill{ID: "rent", Day: 15, Amount: 2500})
		subscriptions(b)
		b.spending(80, time.Time{}, time.Time{})
		b.every(6, 12, func(d time.Time) { b.move(d, -100*float64(3+b.r.Intn(3)), wallet.Cash, "atm", false) })
		return 2500
	}},
	{"saver with a standing order", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(10), Amount: 12000})
		b.bill(bill{ID: "rent", Day: 15, Amount: 3000})
		b.bill(bill{ID: "savings", Day: 11, Amount: 3000, Untracked: true})
		subscriptions(b)
		b.spending(150, time.Time{}, time.Time{})
		return 3000
	}},
	{"no setup given", func(b *builder) float64 {
		b.pay(pay{ID: "salary", Schedule: monthly(28), Amount: 8800, Unstated: true})
		b.bill(bill{ID: "rent", Day: 4, Amount: 3455, Drift: 1})
		subscriptions(b)
		b.spending(140, time.Time{}, time.Time{})
		return 2000
	}},
}

// seedFor keeps shapes from sharing a random stream: with the bare seed,
// every shape's #3 had the very same spending.
func seedFor(name string, seed int64) int64 {
	h := fnv.New64a()
	h.Write([]byte(name))
	return int64(h.Sum64()>>1) + seed
}
