package bench

import (
	"math"
	"time"

	fx "github.com/devnyxie/relorum/flexible"
	"github.com/devnyxie/relorum/wallet"
)

// A MoveCase is money moved around one steady account - lent, repaid,
// taken out as cash, passed on - scored against the same account without
// it. What the move does to Flexible's answer should match what it does to
// the real low: lending 1,000 that never comes back lowers both by 1,000,
// and the answer shouldn't also start expecting more spending every day.
type MoveCase struct {
	Name   string
	Expect string // what should happen, in words
	add    func(b *builder)
}

// moveBase is the steady account every case is added to.
func moveBase(c *MoveCase) Scenario {
	b := newBuilder(seedFor("moves", 1), catalogueStart, catalogueMonths)
	b.pay(pay{ID: "salary", Schedule: monthly(10), Amount: 9000})
	b.bill(bill{ID: "rent", Day: 15, Amount: 3000})
	subscriptions(b)
	b.spending(150, time.Time{}, time.Time{})
	name := "moves: steady account"
	if c != nil {
		c.add(b)
		name = "moves: " + c.Name
	}
	return b.scenario(name, 20000)
}

// moveScored is the stretch scored: settled, and ending before the history
// runs out of next paydays.
var moveScoredTo = catalogueStart.AddDate(0, 0, 215)

// MoveEffect is how far, on average and at worst over-promising, the case
// moved est's answer from where it moved the real low, from the case's
// first move on (before it, nothing could know). Amounts are shares of a
// month's everyday spending.
func MoveEffect(est fx.Estimator, c *MoveCase) (mean, worstOver float64) {
	base, with := moveBase(nil), moveBase(c)
	ctl, r := Run(est, base), Run(est, with)
	at := map[time.Time]Day{}
	for _, d := range ctl.Days {
		at[d.Date] = d
	}
	first := moveScoredTo
	for _, t := range with.Txns {
		if (t.Move != wallet.NotMoved || t.OneOff) && t.Date.Before(first) {
			first = t.Date
		}
	}
	sum, n := 0.0, 0
	for _, d := range r.Days {
		b, ok := at[d.Date]
		if !ok || !d.Scored || d.Date.Before(first) || !d.Date.Before(moveScoredTo) {
			continue
		}
		e := (d.Low - b.Low) - (d.Truth - b.Truth)
		sum += math.Abs(e)
		n++
		worstOver = math.Max(worstOver, e)
	}
	if n > 0 {
		mean = sum / float64(n)
	}
	m := with.MonthSpend()
	return mean / m, worstOver / m
}

func lend(b *builder, day int, amount float64, who string) {
	b.move(b.day(day), amount, wallet.Transfer, who, amount < 0)
}

func cash(b *builder, day int, amount float64) { b.move(b.day(day), amount, wallet.Cash, "", false) }

// MoveCases are the ways money moves without being spent, and the ways
// netting it can go wrong.
var MoveCases = []MoveCase{
	{"lend 1000, repaid 1000 a week later", "no effect", func(b *builder) {
		lend(b, 130, -1000, "anna")
		lend(b, 137, 1000, "anna")
	}},
	{"lend 1000, repaid 5 x 200 weekly", "no effect once repaid", func(b *builder) {
		lend(b, 130, -1000, "anna")
		for i := 1; i <= 5; i++ {
			lend(b, 130+7*i, 200, "anna")
		}
	}},
	{"lend 1000, only 200 comes back", "800 gone, no new habit", func(b *builder) {
		lend(b, 130, -1000, "anna")
		lend(b, 150, 200, "anna")
	}},
	{"lend 1000, repaid 70 days later", "gone until it's back", func(b *builder) {
		lend(b, 120, -1000, "anna")
		lend(b, 190, 1000, "anna")
	}},
	{"receive 1000, pass it on 3 days later", "no effect", func(b *builder) {
		lend(b, 130, 1000, "group")
		lend(b, 133, -1000, "travel agent")
	}},
	{"ATM 400 weekly, cash never updated", "cash spent is spending", func(b *builder) {
		for d := 100; d < 240; d += 7 {
			b.move(b.day(d), -400, wallet.Cash, "atm", false)
		}
	}},
	{"ATM 400, cash +400, spent, cash -400", "400 of spending", func(b *builder) {
		b.move(b.day(130), -400, wallet.Cash, "atm", false)
		cash(b, 130, 400)
		cash(b, 150, -400)
	}},
	{"send 1000, get it back as cash, deposit it", "no effect", func(b *builder) {
		lend(b, 130, -1000, "friend")
		cash(b, 132, 1000)
		b.move(b.day(145), 1000, wallet.Cash, "deposit", false)
		cash(b, 145, -1000)
	}},
	{"standing order 2000 to savings monthly", "scheduled like a bill", func(b *builder) {
		for m := range catalogueMonths {
			b.move(b.from.AddDate(0, m, 10), -2000, wallet.Transfer, "savings", false)
		}
	}},
	{"3000 to savings once", "a decision, not a habit", func(b *builder) {
		lend(b, 130, -3000, "savings")
	}},
	{"gift of 500, nothing sent", "balance only", func(b *builder) {
		lend(b, 130, 500, "grandma")
	}},
	{"1000 to family, unrelated gift of 500", "the gift may cancel half", func(b *builder) {
		lend(b, 125, -1000, "family")
		lend(b, 140, 500, "grandma")
	}},
	{"shop refund 300", "as before: not money moved", func(b *builder) {
		b.plain(b.day(130), -300)
		b.plain(b.day(134), 300)
	}},
	{"dinner 400, friends send 3 x 100 back", "a little cautious", func(b *builder) {
		b.plain(b.day(130), -400)
		for i := 1; i <= 3; i++ {
			lend(b, 130+i, 100, "friend"+string(rune('a'+i)))
		}
	}},
	{"new job's pay filed as a transfer", "pay should be in the setup", func(b *builder) {
		lend(b, 125, -1000, "family")
		lend(b, 128, -800, "cousin")
		lend(b, 140, 9000, "new job")
	}},
	{"lend 1000, repaid in cash, cash not updated", "a decision, not a habit", func(b *builder) {
		lend(b, 130, -1000, "anna")
	}},
	{"500 to family monthly, 500 back once", "scheduled; the 500 back cancels nothing", func(b *builder) {
		for m := range catalogueMonths {
			b.move(b.from.AddDate(0, m, 20), -500, wallet.Transfer, "mum", false)
		}
		lend(b, 140, 500, "mum")
	}},
	{"loan of 10000 in, car bought for 10000", "balance only", func(b *builder) {
		lend(b, 130, 10000, "bank loan")
		b.once(b.day(131), -10000)
	}},
	{"small transfers to and from friends", "a habit: counts", func(b *builder) {
		for d := 100; d < 240; d += 2 {
			lend(b, d, -b.between(30, 80), "friend")
			if d%4 == 0 {
				lend(b, d+1, b.between(30, 80), "friend")
			}
		}
	}},
	{"5000 cash from home paid in", "no effect", func(b *builder) {
		b.move(b.day(130), 5000, wallet.Cash, "deposit", false)
		cash(b, 130, -5000)
	}},
}
