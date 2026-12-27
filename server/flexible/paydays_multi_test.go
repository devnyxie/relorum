package flexible

import (
	"fmt"
	"strings"
	"testing"
	"time"
)

type multiInc struct {
	id     string
	sch    Schedule
	linked bool
	amount float64
	pays   []time.Time
}

type multiCase struct {
	name   string
	incs   []multiInc
	other  []Txn
	today  time.Time
	want   time.Time              // main's next pay
	wantIn map[string][]time.Time // other incomes' arrivals before it
	answer map[time.Time]PayAnswer
}

func runMulti(c multiCase) (time.Time, map[string][]time.Time) {
	var setup []Income
	var txns []Txn
	start := c.today.AddDate(0, 0, -150)
	for d := start; !d.After(c.today); d = d.AddDate(0, 0, 1) {
		txns = append(txns, Txn{Date: d, Amount: -60})
		for _, inc := range c.incs {
			for _, p := range inc.pays {
				if p.Equal(d) {
					t := Txn{Date: d, Amount: inc.amount, PayAnswer: c.answer[d]}
					if inc.linked {
						t.Series = inc.id + "-payer"
					}
					txns = append(txns, t)
				}
			}
		}
		for _, o := range c.other {
			if o.Date.Equal(d) {
				txns = append(txns, o)
			}
		}
	}
	for _, inc := range c.incs {
		i := Income{ID: inc.id, Schedule: inc.sch}
		if inc.linked {
			i.Series = []string{inc.id + "-payer"}
		}
		setup = append(setup, i)
	}
	k := Known{Today: c.today, Setup: Setup{Income: setup}, Balance: 5000, Txns: txns}
	ClaimPay(k.Txns, k.Setup.Income)
	main, _ := mainIncome(k)
	next, _ := nextArrival(main, k)
	end := next
	if end.IsZero() {
		end = c.today.AddDate(0, 0, maxHorizonDays)
	}
	in := map[string][]time.Time{}
	for _, inc := range setup {
		if inc.ID == main.ID {
			continue
		}
		if _, ok := typicalReceipt(inc.ID, k); !ok {
			continue
		}
		in[inc.ID] = arrivals(inc, k, end)
	}
	return next, in
}

func TestPaydays_SeveralIncomes(t *testing.T) {
	m := func(day int) Schedule { return Schedule{Kind: Monthly, Day: day, Weekend: WeekendBefore} }
	months := func(day int, from, to time.Time) []time.Time { return m(day).Dates(from, to) }
	hist := func(day int, to time.Time) []time.Time { return months(day, dd(2026, 8, 1), to) }
	three := func(linked bool, aPays, bPays, cPays []time.Time, today time.Time) []multiInc {
		return []multiInc{
			{"A", m(28), linked, 8000, aPays},
			{"B", m(10), linked, 3000, bPays},
			{"C", m(20), linked, 2000, cPays},
		}
	}
	cases := []multiCase{
		{name: "three employers (linked), Dec 12", incs: three(true, hist(28, dd(2026, 11, 30)), hist(10, dd(2026, 12, 12)), hist(20, dd(2026, 11, 30)), dd(2026, 12, 12)),
			today: dd(2026, 12, 12), want: dd(2026, 12, 28), wantIn: map[string][]time.Time{"C": {dd(2026, 12, 18)}}},
		{name: "three employers (unlinked), Dec 12", incs: three(false, hist(28, dd(2026, 11, 30)), hist(10, dd(2026, 12, 12)), hist(20, dd(2026, 11, 30)), dd(2026, 12, 12)),
			today: dd(2026, 12, 12), want: dd(2026, 12, 28), wantIn: map[string][]time.Time{"C": {dd(2026, 12, 18)}}},
		{name: "three: A 6 days early, B 4 days late, C on time", incs: three(true, append(hist(28, dd(2026, 11, 30)), dd(2026, 12, 22)), append(hist(10, dd(2026, 11, 30)), dd(2026, 12, 14)), hist(20, dd(2026, 12, 22)), dd(2026, 12, 22)),
			today: dd(2026, 12, 22), want: dd(2027, 1, 28), wantIn: map[string][]time.Time{"B": {dd(2027, 1, 8)}, "C": {dd(2027, 1, 20)}}},
		{name: "three (unlinked): A 6 days early, B 4 days late", incs: three(false, append(hist(28, dd(2026, 11, 30)), dd(2026, 12, 22)), append(hist(10, dd(2026, 11, 30)), dd(2026, 12, 14)), hist(20, dd(2026, 12, 22)), dd(2026, 12, 22)),
			today: dd(2026, 12, 22), want: dd(2027, 1, 28), wantIn: map[string][]time.Time{"B": {dd(2027, 1, 8)}, "C": {dd(2027, 1, 20)}}},
		{name: "two on the same day (linked), after both", incs: []multiInc{{"A", m(28), true, 8000, hist(28, dd(2026, 12, 28))}, {"B", m(28), true, 5000, hist(28, dd(2026, 12, 28))}},
			today: dd(2026, 12, 28), want: dd(2027, 1, 28), wantIn: map[string][]time.Time{"B": nil}},
		{name: "two on the same day (unlinked), after both", incs: []multiInc{{"A", m(28), false, 8000, hist(28, dd(2026, 12, 28))}, {"B", m(28), false, 5000, hist(28, dd(2026, 12, 28))}},
			today: dd(2026, 12, 28), want: dd(2027, 1, 28), wantIn: map[string][]time.Time{"B": nil}},
		{name: "two on the same day (unlinked), both early Dec 22", incs: []multiInc{{"A", m(28), false, 8000, append(hist(28, dd(2026, 11, 30)), dd(2026, 12, 22))}, {"B", m(28), false, 7000, append(hist(28, dd(2026, 11, 30)), dd(2026, 12, 22))}},
			today: dd(2026, 12, 22), want: dd(2027, 1, 28), wantIn: map[string][]time.Time{"B": nil}},
		{name: "one employer: salary + bonus 4500 + reimbursement, Dec 15", incs: []multiInc{{"A", m(28), true, 8000, hist(28, dd(2026, 12, 15))}},
			other: []Txn{{Date: dd(2026, 12, 5), Amount: 300, Series: "A-payer"}, {Date: dd(2026, 12, 15), Amount: 4500, Series: "A-payer"}},
			today: dd(2026, 12, 15), want: dd(2026, 12, 28)},
		{name: "one employer: salary + bonus 7000 + reimbursement, Dec 15", incs: []multiInc{{"A", m(28), true, 8000, hist(28, dd(2026, 12, 15))}},
			other: []Txn{{Date: dd(2026, 12, 5), Amount: 300, Series: "A-payer"}, {Date: dd(2026, 12, 15), Amount: 7000, Series: "A-payer"}},
			today: dd(2026, 12, 15), want: dd(2026, 12, 28)},
		{name: "  ...same, user answered 'extra'", incs: []multiInc{{"A", m(28), true, 8000, hist(28, dd(2026, 12, 15))}},
			other: []Txn{{Date: dd(2026, 12, 5), Amount: 300, Series: "A-payer"}, {Date: dd(2026, 12, 15), Amount: 7000, Series: "A-payer", PayAnswer: AnsweredExtra}},
			today: dd(2026, 12, 15), want: dd(2026, 12, 28)},
		{name: "one employer: salary, bonus, reimbursement, after payday", incs: []multiInc{{"A", m(28), true, 8000, hist(28, dd(2026, 12, 29))}},
			other: []Txn{{Date: dd(2026, 12, 5), Amount: 300, Series: "A-payer"}, {Date: dd(2026, 12, 15), Amount: 7000, Series: "A-payer"}},
			today: dd(2026, 12, 29), want: dd(2027, 1, 28)},
		{name: "semi-monthly as two incomes, one series (10th linked, 25th not)", incs: []multiInc{{"S", m(10), true, 4000, append(hist(10, dd(2026, 12, 12)), hist(25, dd(2026, 11, 30))...)}, {"S25", m(25), false, 4000, nil}},
			today: dd(2026, 12, 12), want: dd(2026, 12, 25), wantIn: map[string][]time.Time{}},
		{name: "weekly side gig + monthly salary, gig early", incs: []multiInc{{"A", m(28), true, 8000, hist(28, dd(2026, 11, 30))}, {"G", Schedule{Kind: EveryDays, Every: 7, Anchor: dd(2026, 12, 4)}, true, 500, append(Schedule{Kind: EveryDays, Every: 7, Anchor: dd(2026, 12, 4)}.Dates(dd(2026, 8, 1), dd(2026, 12, 15)), dd(2026, 12, 17))}},
			today: dd(2026, 12, 17), want: dd(2026, 12, 28), wantIn: map[string][]time.Time{"G": {dd(2026, 12, 25)}}},
	}
	pass := 0
	for _, c := range cases {
		got, in := runMulti(c)
		res := "ok      "
		switch {
		case got.IsZero():
			res = "NONE    "
		case got.Before(c.want):
			res = "TOO SOON"
			t.Fail()
		case got.After(c.want):
			res = "LATE    "
		}
		var extra []string
		for id, want := range c.wantIn {
			g := in[id]
			if fmt.Sprint(g) != fmt.Sprint(want) {
				if len(g) > len(want) || (len(g) > 0 && len(want) > 0 && g[0].Before(want[0])) {
					res = "OVER    "
					t.Fail()
				} else if res == "ok      " {
					res = "CAUTIOUS"
				}
			}
			extra = append(extra, fmt.Sprintf("%s:%s", id, fmtDates(g)))
		}
		if res == "ok      " {
			pass++
		}
		t.Logf("MULTI %s | %-62s | want %s got %s | %s\n", res, c.name, c.want.Format("Jan 02"), got.Format("Jan 02"), strings.Join(extra, " "))
	}
	t.Logf("MULTI %d/%d\n", pass, len(cases))
	if pass < 8 {
		t.Errorf("%d of %d exact, want at least 8", pass, len(cases))
	}
}
