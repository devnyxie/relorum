package flexible

import (
	"math/rand"
	"testing"
	"time"
)

// Two incomes, either linked or not, each paid on time, early or late;
// after each payment: is main's next pay or the other's next arrival
// expected sooner than it will come (over-promise)?
func TestPaydays_SeveralIncomesRandom(t *testing.T) {
	r := rand.New(rand.NewSource(11))
	total, exact, over, overB := 0, 0, 0, 0
	for n := 0; n < 1500; n++ {
		sa := Schedule{Kind: Monthly, Day: 1 + r.Intn(31), Weekend: WeekendBefore}
		sb := Schedule{Kind: Monthly, Day: 1 + r.Intn(31), Weekend: WeekendAfter}
		if r.Intn(3) == 0 {
			sb = Schedule{Kind: EveryDays, Every: 14, Anchor: dd(2026, 1, 2)}
		}
		la, lb := r.Intn(2) == 0, r.Intn(2) == 0
		amtB := 2000 + 5000*r.Float64()
		jitter := func(d time.Time, maxEarly int) time.Time {
			switch x := r.Float64(); {
			case x < 0.15:
				return d.AddDate(0, 0, -1-r.Intn(maxEarly))
			case x < 0.25:
				return d.AddDate(0, 0, 1+r.Intn(3))
			}
			return d
		}
		duesA := sa.Dates(dd(2026, 3, 1), dd(2027, 3, 1))
		duesB := sb.Dates(dd(2026, 3, 1), dd(2027, 3, 1))
		var txns []Txn
		var evs []ev
		for i := 0; i < 9; i++ {
			p := jitter(duesA[i], 9)
			txns = append(txns, Txn{Date: p, Amount: 8000 * (0.97 + 0.06*r.Float64()), Series: ser(la, "A")})
			evs = append(evs, ev{p, true, i})
		}
		for i := 0; i < len(duesB)-2 && duesB[i].Before(duesA[9]); i++ {
			p := jitter(duesB[i], 4)
			txns = append(txns, Txn{Date: p, Amount: amtB, Series: ser(lb, "B")})
			evs = append(evs, ev{p, false, i})
		}
		for d := dd(2026, 2, 1); d.Before(dd(2027, 1, 31)); d = d.AddDate(0, 0, 1) {
			txns = append(txns, Txn{Date: d, Amount: -60})
		}
		sortTxns(txns)
		incA := Income{ID: "A", Schedule: sa}
		incB := Income{ID: "B", Schedule: sb}
		if la {
			incA.Series = []string{"A"}
		}
		if lb {
			incB.Series = []string{"B"}
		}
		for _, e := range evs {
			if e.d.Before(dd(2026, 6, 15)) {
				continue
			}
			var upto []Txn
			for _, t := range txns {
				if !t.Date.After(e.d) {
					upto = append(upto, t)
				}
			}
			k := Known{Today: e.d, Balance: 5000, Setup: Setup{Income: []Income{incA, incB}}, Txns: upto}
			ClaimPay(k.Txns, k.Setup.Income)
			// truth: next A due after the last A pay; next B due after the last B pay
			nextA := truthNext(duesA, evs, true, e.d)
			nextB := truthNext(duesB, evs, false, e.d)
			main, _ := mainIncome(k)
			if main.ID != "A" {
				continue
			}
			got, ok := nextArrival(incA, k)
			total++
			if ok && got.Equal(nextA) {
				exact++
			}
			if ok && got.Before(nextA) {
				t.Logf("main too soon: A %+v, B %+v, today %s: got %s, due %s", sa, sb, e.d.Format(time.DateOnly), got.Format(time.DateOnly), nextA.Format(time.DateOnly))
				over++
			}
			end := got
			if !ok {
				end = e.d.AddDate(0, 0, maxHorizonDays)
			}
			if b := arrivals(incB, k, end); len(b) > 0 && b[0].Before(nextB) {
				t.Logf("other too soon: B %+v, today %s: got %s, due %s", sb, e.d.Format(time.DateOnly), b[0].Format(time.DateOnly), nextB.Format(time.DateOnly))
				overB++
			}
		}
	}
	t.Logf("MULTIRAND %d checks | main exact %.1f%% | main too soon %.2f%% | other income expected before it's due %.2f%%\n",
		total, 100*float64(exact)/float64(total), 100*float64(over)/float64(total), 100*float64(overB)/float64(total))
	// overB left: two unlinked incomes paid within days of each other.
	if over > 0 || float64(overB) > 0.001*float64(total) || float64(exact) < 0.59*float64(total) {
		t.Errorf("main too soon %d, other too soon %d, exact %d of %d", over, overB, exact, total)
	}
}

func ser(linked bool, id string) string {
	if linked {
		return id
	}
	return "unlinked-" + id
}

type ev struct {
	d time.Time
	a bool
	i int
}

// truthNext: for the first due not paid by today, the earlier of the due
// date and the day its pay actually came.
func truthNext(dues []time.Time, evs []ev, a bool, today time.Time) time.Time {
	paid := map[int]time.Time{}
	for _, v := range evs {
		if v.a == a {
			paid[v.i] = v.d
		}
	}
	for i, d := range dues {
		p, ok := paid[i]
		if ok && !p.After(today) {
			continue
		}
		if ok && p.Before(d) {
			return p
		}
		return d
	}
	return time.Time{}
}
