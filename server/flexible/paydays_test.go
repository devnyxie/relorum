package flexible

import (
	"math/rand"
	"strings"
	"testing"
	"time"
)

type payCase struct {
	name   string
	inc    Schedule
	pays   []time.Time // salary payments, linked series
	other  []Txn       // anything else in (bonus, renamed payer)
	today  time.Time
	want   time.Time
	source string
}

func nextArrival(inc Income, k Known) (time.Time, bool) {
	next, _, ok := nextPay(inc, k)
	return next, ok
}

func dd(y, m, d int) time.Time { return time.Date(y, time.Month(m), d, 0, 0, 0, 0, time.UTC) }

// nextPayFor runs what production runs: ClaimPay over raw credits, then
// the next expected arrival.
func nextPayFor(s Schedule, pays []time.Time, other []Txn, today time.Time) (time.Time, bool) {
	inc := Income{ID: "salary", Schedule: s, Series: []string{"employer"}}
	var txns []Txn
	start := pays[0].AddDate(0, 0, -40)
	for d := start; !d.After(today); d = d.AddDate(0, 0, 1) {
		txns = append(txns, Txn{Date: d, Amount: -60})
		for _, p := range pays {
			if p.Equal(d) {
				txns = append(txns, Txn{Date: d, Amount: 8000, Series: "employer"})
			}
		}
		for _, o := range other {
			if o.Date.Equal(d) {
				txns = append(txns, o)
			}
		}
	}
	k := Known{Today: today, Setup: Setup{Income: []Income{inc}}, Balance: 5000, Txns: txns}
	ClaimPay(k.Txns, k.Setup.Income)
	return nextArrival(inc, k)
}

func TestPaydays_SalaryCases(t *testing.T) {
	m28 := Schedule{Kind: Monthly, Day: 28, Weekend: WeekendBefore}
	m10 := Schedule{Kind: Monthly, Day: 10, Weekend: WeekendBefore}
	m31 := Schedule{Kind: Monthly, Day: 31, Weekend: WeekendBefore}
	lwd := Schedule{Kind: LastWorkingDay}
	wk := Schedule{Kind: EveryDays, Every: 7, Anchor: dd(2026, 12, 4)}
	bi := Schedule{Kind: EveryDays, Every: 14, Anchor: dd(2026, 12, 4)}
	hist := []time.Time{dd(2026, 9, 28), dd(2026, 10, 28), dd(2026, 11, 27)}
	with := func(extra ...time.Time) []time.Time { return append(append([]time.Time{}, hist...), extra...) }
	bonus := func(d time.Time, amount float64) Txn { return Txn{Date: d, Amount: amount, Series: "employer"} }
	renamed := func(d time.Time) Txn { return Txn{Date: d, Amount: 8000, Series: "new payroll provider"} }
	cases := []payCase{
		{"28th, nothing new yet", m28, hist, nil, dd(2026, 12, 22), dd(2026, 12, 28), "sanity"},
		{"28th, paid 6 days early (Christmas)", m28, with(dd(2026, 12, 22)), nil, dd(2026, 12, 22), dd(2027, 1, 28), "this user"},
		{"28th, paid on the working day before a holiday (Dec 24)", m28, with(dd(2026, 12, 24)), nil, dd(2026, 12, 24), dd(2027, 1, 28), "PL Art. 85: day off → day before"},
		{"28th, paid 9 days early", m28, with(dd(2026, 12, 19)), nil, dd(2026, 12, 19), dd(2027, 1, 28), "holiday run"},
		{"28th, paid 12 days early", m28, with(dd(2026, 12, 16)), nil, dd(2026, 12, 16), dd(2027, 1, 28), "very early holiday run"},
		{"28th, paid 2 days late", m28, with(dd(2026, 12, 30)), nil, dd(2026, 12, 30), dd(2027, 1, 28), "bank delay"},
		{"28th, paid 7 days late", m28, with(dd(2027, 1, 4)), nil, dd(2027, 1, 4), dd(2027, 1, 28), "late payroll"},
		{"payday moved for good to the 20th (3 months)", m28, with(dd(2026, 12, 18), dd(2027, 1, 20), dd(2027, 2, 19)), nil, dd(2027, 2, 19), dd(2027, 3, 19), "new employer, setup not updated"},
		{"payday moved for good to the 10th", m28, with(dd(2026, 12, 10), dd(2027, 1, 8), dd(2027, 2, 10)), nil, dd(2027, 2, 10), dd(2027, 3, 10), "new employer, setup not updated"},
		{"salary-sized bonus mid-month (Dec 15)", m28, hist, []Txn{bonus(dd(2026, 12, 15), 8000)}, dd(2026, 12, 15), dd(2026, 12, 28), "bonus"},
		{"Christmas bonus 4 days before payday", m28, hist, []Txn{bonus(dd(2026, 12, 24), 3000)}, dd(2026, 12, 24), dd(2026, 12, 28), "bonus"},
		{"paid early by a renamed payer (not linked)", m28, hist, []Txn{renamed(dd(2026, 12, 22))}, dd(2026, 12, 22), dd(2027, 1, 28), "payroll provider change"},
		{"last working day, paid 8 days early (Dec 23)", lwd, []time.Time{dd(2026, 9, 30), dd(2026, 10, 30), dd(2026, 11, 30), dd(2026, 12, 23)}, nil, dd(2026, 12, 23), dd(2027, 1, 29), "UK-style holiday run"},
		{"last working day, on time", lwd, []time.Time{dd(2026, 9, 30), dd(2026, 10, 30), dd(2026, 11, 30)}, nil, dd(2026, 12, 5), dd(2026, 12, 31), "sanity"},
		{"10th, Sunday → Friday Jan 8", m10, []time.Time{dd(2026, 10, 9), dd(2026, 11, 10), dd(2026, 12, 10), dd(2027, 1, 8)}, nil, dd(2027, 1, 8), dd(2027, 2, 10), "PL typical"},
		{"10th, January's pay sent before Christmas (16 days early)", m10, []time.Time{dd(2026, 10, 9), dd(2026, 11, 10), dd(2026, 12, 10), dd(2026, 12, 23)}, nil, dd(2026, 12, 23), dd(2027, 2, 10), "PL holiday run"},
		{"31st → Feb 26 (28th is a Sunday)", m31, []time.Time{dd(2026, 10, 30), dd(2026, 11, 30), dd(2026, 12, 31), dd(2027, 1, 29)}, nil, dd(2027, 2, 1), dd(2027, 2, 26), "short month"},
		{"weekly, on time", wk, []time.Time{dd(2026, 12, 4), dd(2026, 12, 11)}, nil, dd(2026, 12, 16), dd(2026, 12, 18), "sanity"},
		{"weekly, Christmas Friday paid Thursday", wk, []time.Time{dd(2026, 12, 4), dd(2026, 12, 11), dd(2026, 12, 18), dd(2026, 12, 24)}, nil, dd(2026, 12, 24), dd(2027, 1, 1), "holiday"},
		{"weekly, extra payroll payment midweek", wk, []time.Time{dd(2026, 12, 4), dd(2026, 12, 11)}, []Txn{bonus(dd(2026, 12, 16), 400)}, dd(2026, 12, 16), dd(2026, 12, 18), "expense reimbursement"},
		{"fortnightly, New Year's Day pay sent Dec 24", bi, []time.Time{dd(2026, 12, 4), dd(2026, 12, 18), dd(2026, 12, 24)}, nil, dd(2026, 12, 24), dd(2027, 1, 15), "holiday"},
		{"fortnightly, paid 3 days late", bi, []time.Time{dd(2026, 12, 4), dd(2026, 12, 21)}, nil, dd(2026, 12, 21), dd(2027, 1, 1), "bank holiday delay"},
	}
	pass := 0
	for _, c := range cases {
		got, ok := nextPayFor(c.inc, c.pays, c.other, c.today)
		res := "ok      "
		switch {
		case !ok:
			res = "NONE    "
		case got.Before(c.want):
			res = "TOO SOON"
			t.Fail()
		case got.After(c.want):
			res = "LATE    "
		default:
			pass++
		}
		t.Logf("CASE %s | %-58s | want %s got %s | %s\n", res, c.name, c.want.Format("Jan 02"), got.Format("Jan 02"), c.source)
	}
	t.Logf("CASES %d/%d\n", pass, len(cases))
	if pass < 18 {
		t.Errorf("%d of %d salary cases exact, want at least 18", pass, len(cases))
	}
}

// Random histories: each pay on time, early (holiday, under half a period)
// or late (1-3 days); optionally a payroll bonus mid-period. After each
// payment, the next expected pay must be the next due date.
func TestPaydays_RandomHistories(t *testing.T) {
	for _, withBonus := range []bool{false, true} {
		r := rand.New(rand.NewSource(7))
		wrong, total, tooSoon := 0, 0, 0
		lateDays, soonDays := 0.0, 0.0
		for n := 0; n < 3000; n++ {
			var s Schedule
			var maxEarly int
			switch r.Intn(4) {
			case 0:
				s = Schedule{Kind: Monthly, Day: 1 + r.Intn(31), Weekend: []WeekendRule{WeekendBefore, WeekendAfter, WeekendStays}[r.Intn(3)]}
				maxEarly = 9
			case 1:
				s = Schedule{Kind: LastWorkingDay}
				maxEarly = 9
			case 2:
				s = Schedule{Kind: EveryDays, Every: 7, Anchor: dd(2026, 1, 2)}
				maxEarly = 2
			default:
				s = Schedule{Kind: EveryDays, Every: 14, Anchor: dd(2026, 1, 2)}
				maxEarly = 5
			}
			dues := s.Dates(dd(2026, 3, 1), dd(2027, 3, 1))
			var pays []time.Time
			var other []Txn
			for i := 0; i < len(dues)-2 && i < 10; i++ {
				p := dues[i]
				switch x := r.Float64(); {
				case x < 0.15:
					p = p.AddDate(0, 0, -1-r.Intn(maxEarly))
				case x < 0.25:
					p = p.AddDate(0, 0, 1+r.Intn(3))
				}
				pays = append(pays, p)
				if withBonus && r.Float64() < 0.2 {
					gap := int(dues[i+1].Sub(dues[i]).Hours() / 24)
					other = append(other, Txn{Date: dues[i].AddDate(0, 0, gap/2), Amount: 8000 * (0.2 + r.Float64()), Series: "employer"})
				}
				if i < 3 {
					continue
				}
				today := p
				if len(other) > 0 && other[len(other)-1].Date.After(today) && other[len(other)-1].Date.Before(dues[i+1]) {
					today = other[len(other)-1].Date
				}
				got, ok := nextPayFor(s, pays, other, today)
				total++
				if !ok || !got.Equal(dues[i+1]) {
					wrong++
					if ok && got.Before(dues[i+1]) {
						tooSoon++
						soonDays += dues[i+1].Sub(got).Hours() / 24
					} else if ok {
						lateDays += got.Sub(dues[i+1]).Hours() / 24
					}
				}
			}
		}
		late := wrong - tooSoon
		if tooSoon > 0 {
			t.Errorf("bonus=%v: %d histories expect pay too soon", withBonus, tooSoon)
		}
		if minExact := map[bool]float64{false: 61, true: 58}[withBonus]; 100*float64(total-wrong)/float64(total) < minExact {
			t.Errorf("bonus=%v: under %.0f%% exact", withBonus, minExact)
		}
		t.Logf("RANDOM bonus=%-5v exact %.1f%% | later than due (cautious) %.1f%%, avg %.1f days | too soon (over-promise) %.1f%%, avg %.1f days\n",
			withBonus, 100*float64(total-wrong)/float64(total), 100*float64(late)/float64(total), lateDays/max(1, float64(late)),
			100*float64(tooSoon)/float64(total), soonDays/max(1, float64(tooSoon)))
	}
}

func fmtDates(ds []time.Time) string {
	var out []string
	for _, d := range ds {
		out = append(out, d.Format("Jan02"))
	}
	return strings.Join(out, ",")
}
