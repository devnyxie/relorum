package flexible

import (
	"testing"
	"time"
)

type bMultiPay struct {
	inc   Income
	pays  []time.Time
	amt   float64
	extra []Txn
}

type bMultiCase struct {
	name  string
	srcs  []bMultiPay
	today time.Time
	want  map[string]time.Time // next expected arrival per income
	main  string
}

func bRunMulti(c bMultiCase) (map[string]time.Time, string) {
	var txns []Txn
	first := c.today
	for _, s := range c.srcs {
		for _, p := range s.pays {
			if p.Before(first) {
				first = p
			}
		}
	}
	for d := first.AddDate(0, 0, -40); !d.After(c.today); d = d.AddDate(0, 0, 1) {
		txns = append(txns, Txn{Date: d, Amount: -60})
		for _, s := range c.srcs {
			for _, p := range s.pays {
				if p.Equal(d) {
					txns = append(txns, Txn{Date: d, Amount: s.amt, Series: s.inc.Series[0]})
				}
			}
			for _, e := range s.extra {
				if e.Date.Equal(d) {
					txns = append(txns, e)
				}
			}
		}
	}
	var incs []Income
	for _, s := range c.srcs {
		incs = append(incs, s.inc)
	}
	k := Known{Today: c.today, Setup: Setup{Income: incs}, Balance: 5000, Txns: txns}
	ClaimPay(k.Txns, k.Setup.Income)
	got := map[string]time.Time{}
	for _, inc := range incs {
		if n, ok := nextArrival(inc, k); ok {
			got[inc.ID] = n
		}
	}
	m, _ := mainIncome(k)
	return got, m.ID
}

func TestPaydays_SeveralIncomesMore(t *testing.T) {
	inc := func(id string, s Schedule) Income {
		return Income{ID: id, Schedule: s, Series: []string{id + "-payer"}}
	}
	m := func(day int) Schedule { return Schedule{Kind: Monthly, Day: day, Weekend: WeekendBefore} }
	bi := Schedule{Kind: EveryDays, Every: 14, Anchor: dd(2026, 12, 4)}
	A := inc("A", m(28))
	B := inc("B", m(10))
	C := inc("C", bi)
	B25 := inc("B", m(25))
	A28same := inc("A2", m(28))
	aHist := []time.Time{dd(2026, 9, 28), dd(2026, 10, 28), dd(2026, 11, 27)}
	bHist := []time.Time{dd(2026, 9, 10), dd(2026, 10, 9), dd(2026, 11, 10), dd(2026, 12, 10)}
	cHist := []time.Time{dd(2026, 10, 9), dd(2026, 10, 23), dd(2026, 11, 6), dd(2026, 11, 20), dd(2026, 12, 4), dd(2026, 12, 18)}
	b25Hist := []time.Time{dd(2026, 9, 25), dd(2026, 10, 23), dd(2026, 11, 25)}
	with := func(h []time.Time, extra ...time.Time) []time.Time {
		return append(append([]time.Time{}, h...), extra...)
	}
	ex := func(id string, d time.Time, a float64) Txn { return Txn{Date: d, Amount: a, Series: id + "-payer"} }
	cases := []bMultiCase{
		{"3 employers, different days, all on time", []bMultiPay{{A, aHist, 8000, nil}, {B, bHist, 3000, nil}, {C, cHist, 1500, nil}}, dd(2026, 12, 22),
			map[string]time.Time{"A": dd(2026, 12, 28), "B": dd(2027, 1, 8), "C": dd(2027, 1, 1)}, "A"},
		{"3 employers, A 6 days early, B 4 days late", []bMultiPay{{A, with(aHist, dd(2026, 12, 22)), 8000, nil}, {B, with(bHist[:3], dd(2026, 12, 14)), 3000, nil}, {C, cHist, 1500, nil}}, dd(2026, 12, 22),
			map[string]time.Time{"A": dd(2027, 1, 28), "B": dd(2027, 1, 8), "C": dd(2027, 1, 1)}, "A"},
		{"3 employers, C (fortnightly) paid early Dec 24, A early", []bMultiPay{{A, with(aHist, dd(2026, 12, 22)), 8000, nil}, {B, bHist, 3000, nil}, {C, with(cHist, dd(2026, 12, 24)), 1500, nil}}, dd(2026, 12, 24),
			map[string]time.Time{"A": dd(2027, 1, 28), "B": dd(2027, 1, 8), "C": dd(2027, 1, 15)}, "A"},
		{"2nd employer pays 3 days before main (25th vs 28th)", []bMultiPay{{A, aHist, 8000, nil}, {B25, with(b25Hist, dd(2026, 12, 25)), 5000, nil}}, dd(2026, 12, 25),
			map[string]time.Time{"A": dd(2026, 12, 28), "B": dd(2027, 1, 25)}, "A"},
		{"2 employers same day, both on time", []bMultiPay{{A, with(aHist, dd(2026, 12, 28)), 8000, nil}, {A28same, with(aHist, dd(2026, 12, 28)), 6000, nil}}, dd(2026, 12, 28),
			map[string]time.Time{"A": dd(2027, 1, 28), "A2": dd(2027, 1, 28)}, "A"},
		{"2 employers same day, both early Dec 22", []bMultiPay{{A, with(aHist, dd(2026, 12, 22)), 8000, nil}, {A28same, with(aHist, dd(2026, 12, 22)), 6000, nil}}, dd(2026, 12, 22),
			map[string]time.Time{"A": dd(2027, 1, 28), "A2": dd(2027, 1, 28)}, "A"},
		{"2 employers same day, only the small one early", []bMultiPay{{A, aHist, 8000, nil}, {A28same, with(aHist, dd(2026, 12, 22)), 6000, nil}}, dd(2026, 12, 22),
			map[string]time.Time{"A": dd(2026, 12, 28), "A2": dd(2027, 1, 28)}, "A"},
		{"1 employer: salary + bonus 3000 + reimbursement 400", []bMultiPay{{A, with(aHist), 8000, []Txn{ex("A", dd(2026, 12, 10), 3000), ex("A", dd(2026, 12, 15), 400)}}}, dd(2026, 12, 15),
			map[string]time.Time{"A": dd(2026, 12, 28)}, "A"},
		{"1 employer: salary on time + same-day bonus 5000 + reimb", []bMultiPay{{A, with(aHist, dd(2026, 12, 28)), 8000, []Txn{ex("A", dd(2026, 12, 28), 5000), ex("A", dd(2026, 12, 29), 400)}}}, dd(2026, 12, 29),
			map[string]time.Time{"A": dd(2027, 1, 28)}, "A"},
		{"1 employer: bonus 6000 Dec 10, reimb Dec 15, salary early Dec 22", []bMultiPay{{A, with(aHist, dd(2026, 12, 22)), 8000, []Txn{ex("A", dd(2026, 12, 10), 6000), ex("A", dd(2026, 12, 15), 400)}}}, dd(2026, 12, 22),
			map[string]time.Time{"A": dd(2027, 1, 28)}, "A"},
		{"weekly source: 3 pays + bonus in a month", []bMultiPay{{inc("W", Schedule{Kind: EveryDays, Every: 7, Anchor: dd(2026, 12, 4)}), []time.Time{dd(2026, 11, 20), dd(2026, 11, 27), dd(2026, 12, 4), dd(2026, 12, 11), dd(2026, 12, 18)}, 2000, []Txn{ex("W", dd(2026, 12, 18), 2000)}}}, dd(2026, 12, 18),
			map[string]time.Time{"W": dd(2026, 12, 25)}, "W"},
	}
	pass, total := 0, 0
	for _, c := range cases {
		got, main := bRunMulti(c)
		for id, w := range c.want {
			total++
			g, ok := got[id]
			res := "ok      "
			switch {
			case !ok:
				res = "NONE    "
			case g.Before(w):
				res = "TOO SOON"
				t.Fail()
			case g.After(w):
				res = "LATE    "
			default:
				pass++
			}
			t.Logf("MULTI %s | %-60s %-3s | want %s got %s\n", res, c.name, id, w.Format("Jan 02"), g.Format("Jan 02"))
		}
		total++
		if main == c.main {
			pass++
		} else {
			t.Logf("MULTI MAIN    | %-60s | main %s want %s\n", c.name, main, c.main)
		}
	}
	t.Logf("MULTI %d/%d\n", pass, total)
	if pass < 31 {
		t.Errorf("%d of %d exact, want at least 31", pass, total)
	}
}
