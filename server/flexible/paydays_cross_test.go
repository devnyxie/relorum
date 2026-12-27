package flexible

import (
	"testing"
	"time"
)

type xInc struct {
	inc    Income
	amount float64
	pays   []time.Time
}

func xRun(incs []xInc, other []Txn, today time.Time) map[string]time.Time {
	var txns []Txn
	for d := today.AddDate(0, 0, -150); !d.After(today); d = d.AddDate(0, 0, 1) {
		txns = append(txns, Txn{Date: d, Amount: -60})
		for _, x := range incs {
			for _, p := range x.pays {
				if p.Equal(d) {
					s := ""
					if len(x.inc.Series) > 0 {
						s = x.inc.Series[0]
					}
					txns = append(txns, Txn{Date: d, Amount: x.amount, Series: s})
				}
			}
		}
		for _, o := range other {
			if o.Date.Equal(d) {
				txns = append(txns, o)
			}
		}
	}
	var setup []Income
	for _, x := range incs {
		setup = append(setup, x.inc)
	}
	k := Known{Today: today, Balance: 5000, Txns: txns, Setup: Setup{Income: setup}}
	ClaimPay(k.Txns, k.Setup.Income)
	out := map[string]time.Time{}
	for _, inc := range setup {
		if n, ok := nextArrival(inc, k); ok {
			out[inc.ID] = n
		}
	}
	return out
}

func TestPaydays_CrossReviewCases(t *testing.T) {
	m := func(day int, w WeekendRule) Schedule { return Schedule{Kind: Monthly, Day: day, Weekend: w} }
	months := func(day, from, n int) []time.Time {
		var o []time.Time
		for i := 0; i < n; i++ {
			o = append(o, dd(2026, from+i, day))
		}
		return o
	}
	type c struct {
		name  string
		incs  []xInc
		other []Txn
		today time.Time
		want  map[string]time.Time
	}
	A := Income{ID: "A", Schedule: m(16, WeekendBefore)}
	B := Income{ID: "B", Schedule: m(18, WeekendAfter)}
	cases := []c{
		{"two UNLINKED incomes, 16th (8000) and 18th (6600)", []xInc{{A, 8000, months(16, 7, 5)}, {B, 6600, months(18, 7, 5)}}, nil, dd(2026, 11, 18),
			map[string]time.Time{"A": dd(2026, 12, 16), "B": dd(2026, 12, 18)}},
		{"Jan pay sent Dec 19 (20 days early for the 10th)", []xInc{{Income{ID: "S", Schedule: m(10, WeekendBefore), Series: []string{"emp"}}, 8000, []time.Time{dd(2026, 10, 9), dd(2026, 11, 10), dd(2026, 12, 10), dd(2026, 12, 19)}}}, nil, dd(2026, 12, 19),
			map[string]time.Time{"S": dd(2027, 2, 10)}},
		{"salary-sized bonus 3 days after payday", []xInc{{Income{ID: "S", Schedule: m(28, WeekendBefore), Series: []string{"emp"}}, 8000, []time.Time{dd(2026, 9, 28), dd(2026, 10, 28), dd(2026, 11, 27)}}}, []Txn{{Date: dd(2026, 11, 30), Amount: 8000, Series: "emp"}}, dd(2026, 11, 30),
			map[string]time.Time{"S": dd(2026, 12, 28)}},
		{"pay 13 days late (Jan 10 for Dec 28)", []xInc{{Income{ID: "S", Schedule: m(28, WeekendBefore), Series: []string{"emp"}}, 8000, []time.Time{dd(2026, 9, 28), dd(2026, 10, 28), dd(2026, 11, 27), dd(2027, 1, 10)}}}, nil, dd(2027, 1, 10),
			map[string]time.Time{"S": dd(2027, 1, 28)}},
	}
	for _, x := range cases {
		got := xRun(x.incs, x.other, x.today)
		for id, w := range x.want {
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
			}
			t.Logf("CROSS %s | %-52s %s | want %s got %s\n", res, x.name, id, w.Format("Jan 02"), g.Format("Jan 02"))
		}
	}
}
