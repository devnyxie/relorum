package flexible

import (
	"fmt"
	"math/rand"
	"testing"
	"time"
)

// Several incomes with holiday-early, late and renamed pay, and extras from
// the same payer (same-day bonus, a separate 13th salary, small refunds).
// Checked every day: the next pay expected for each income against the due
// date of its next pay not yet arrived.
func TestPaydays_Pressure(t *testing.T) {
	r := rand.New(rand.NewSource(11))
	type stat struct {
		n, exact, soon, none int
		soonDays, lateDays   float64
	}
	stats := map[string]*stat{"main": {}, "other": {}}
	randSched := func() Schedule {
		switch r.Intn(4) {
		case 0, 1:
			return Schedule{Kind: Monthly, Day: 1 + r.Intn(31), Weekend: []WeekendRule{WeekendBefore, WeekendAfter, WeekendStays}[r.Intn(3)]}
		case 2:
			return Schedule{Kind: LastWorkingDay}
		}
		return Schedule{Kind: EveryDays, Every: []int{7, 14}[r.Intn(2)], Anchor: dd(2026, 1, 2+r.Intn(7))}
	}
	start, stop := dd(2026, 3, 1), dd(2026, 12, 31)
	for h := 0; h < 600; h++ {
		type src struct {
			inc    Income
			amount float64
			pays   [][2]time.Time // due, arrived
		}
		nsrc := 1 + r.Intn(3)
		var srcs []*src
		var txns []Txn
		for i := 0; i < nsrc; i++ {
			s := &src{inc: Income{ID: fmt.Sprint("inc", i), Schedule: randSched(), Series: []string{fmt.Sprint("payer", i)}}, amount: []float64{8000, 3000, 1500}[i]}
			if i == 0 && s.inc.Schedule.Kind == EveryDays {
				s.amount = 8000 * float64(s.inc.Schedule.Every) / 30
			}
			period := periodOf(s.inc.Schedule)
			for _, due := range s.inc.Schedule.Dates(start, stop.AddDate(0, 0, 60)) {
				p := due
				switch x := r.Float64(); {
				case x < 0.08:
					p = p.AddDate(0, 0, -1-r.Intn(max(1, period/2-1)))
				case x < 0.18:
					p = p.AddDate(0, 0, 1+r.Intn(3))
				}
				s.pays = append(s.pays, [2]time.Time{due, p})
				series := s.inc.Series[0]
				if r.Float64() < 0.05 {
					series = fmt.Sprint("renamed", i, r.Intn(1000))
				}
				txns = append(txns, Txn{Date: p, Amount: s.amount * (1 + 0.03*r.NormFloat64()), Series: series})
				if r.Float64() < 0.15 {
					switch r.Intn(3) {
					case 0:
						txns = append(txns, Txn{Date: p, Amount: s.amount * (0.2 + r.Float64()), Series: s.inc.Series[0]})
					case 1:
						txns = append(txns, Txn{Date: due.AddDate(0, 0, -r.Intn(period)), Amount: s.amount, Series: s.inc.Series[0]})
					default:
						txns = append(txns, Txn{Date: due.AddDate(0, 0, -r.Intn(period)), Amount: s.amount * 0.05, Series: s.inc.Series[0]})
					}
				}
			}
			srcs = append(srcs, s)
		}
		for d := start.AddDate(0, 0, -40); !d.After(stop); d = d.AddDate(0, 0, 1) {
			txns = append(txns, Txn{Date: d, Amount: -100})
		}
		bSortTxns(txns)
		var incs []Income
		for _, s := range srcs {
			incs = append(incs, s.inc)
		}
		for today := stop.AddDate(0, 0, -60); !today.After(stop); today = today.AddDate(0, 0, 3) {
			var known []Txn
			for _, x := range txns {
				if !x.Date.After(today) {
					known = append(known, x)
				}
			}
			k := Known{Today: today, Balance: 5000, Txns: known, Setup: Setup{Income: incs}}
			ClaimPay(k.Txns, k.Setup.Income)
			end := today.AddDate(0, 0, maxHorizonDays)
			for i, s := range srcs {
				var truth time.Time
				for _, p := range s.pays {
					if p[1].After(today) {
						truth = p[0]
						if !truth.After(today) {
							truth = today.AddDate(0, 0, 1)
						}
						break
					}
				}
				if !truth.Before(end) {
					continue
				}
				st := stats["other"]
				if i == 0 {
					st = stats["main"]
				}
				st.n++
				a := arrivals(s.inc, k, end)
				switch {
				case len(a) == 0:
					st.none++
				case a[0].Equal(truth):
					st.exact++
				case a[0].Before(truth):
					st.soon++
					st.soonDays += truth.Sub(a[0]).Hours() / 24
				default:
					st.lateDays += a[0].Sub(truth).Hours() / 24
				}
			}
		}
	}
	for _, k := range []string{"main", "other"} {
		s := stats[k]
		late := s.n - s.exact - s.soon - s.none
		if s.soon > 0 || float64(s.exact) < 0.66*float64(s.n) {
			t.Errorf("%s: %d too soon, %d of %d exact", k, s.soon, s.exact, s.n)
		}
		t.Logf("PRESSURE %-5s n=%d exact %.1f%% | cautious %.1f%% avg %.1f d | TOO SOON %.2f%% avg %.1f d | none %.1f%%\n", k, s.n,
			100*float64(s.exact)/float64(s.n), 100*float64(late)/float64(s.n), s.lateDays/max(1, float64(late)),
			100*float64(s.soon)/float64(s.n), s.soonDays/max(1, float64(s.soon)), 100*float64(s.none)/float64(s.n))
	}
}

func bSortTxns(t []Txn) {
	for i := 1; i < len(t); i++ {
		for j := i; j > 0 && t[j].Date.Before(t[j-1].Date); j-- {
			t[j], t[j-1] = t[j-1], t[j]
		}
	}
}

func periodOf(s Schedule) int {
	if s.Kind == EveryDays {
		return s.Every
	}
	return 30
}
