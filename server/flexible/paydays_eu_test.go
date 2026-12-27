package flexible

import (
	"testing"
	"time"
)

// EU extra salaries: a 13th/14th month or holiday allowance from the same
// employer account, on or near the regular pay.
func TestPaydays_EuropeanExtraSalaries(t *testing.T) {
	lwd := Schedule{Kind: LastWorkingDay}
	m27 := Schedule{Kind: Monthly, Day: 27, Weekend: WeekendBefore}
	m25 := Schedule{Kind: Monthly, Day: 25, Weekend: WeekendBefore}
	m28 := Schedule{Kind: Monthly, Day: 28, Weekend: WeekendBefore}
	extra := func(d time.Time, amount float64) Txn { return Txn{Date: d, Amount: amount, Series: "employer"} }
	lwdHist := []time.Time{dd(2026, 9, 30), dd(2026, 10, 30), dd(2026, 11, 30)}
	m27Hist := []time.Time{dd(2026, 9, 25), dd(2026, 10, 27), dd(2026, 11, 27)}
	cases := []payCase{
		{"ES: paga extra de Navidad Dec 18, salary Dec 31", lwd, lwdHist, []Txn{extra(dd(2026, 12, 18), 8000)}, dd(2026, 12, 18), dd(2026, 12, 31), "14 pagas"},
		{"ES: paga extra paid with Dec salary (one double credit)", lwd, append(append([]time.Time{}, lwdHist...), dd(2026, 12, 31)), []Txn{extra(dd(2026, 12, 31), 8000)}, dd(2026, 12, 31), dd(2027, 1, 29), "14 pagas"},
		{"IT: tredicesima Dec 20, salary Dec 27", m27, m27Hist, []Txn{extra(dd(2026, 12, 18), 8000)}, dd(2026, 12, 18), dd(2026, 12, 25), "13th month"},
		{"PT: subsídio de Natal by Dec 15, salary Dec 31", lwd, lwdHist, []Txn{extra(dd(2026, 12, 15), 8000)}, dd(2026, 12, 15), dd(2026, 12, 31), "14 months"},
		{"AT: Weihnachtsremuneration with Nov salary, same day", lwd, []time.Time{dd(2026, 8, 31), dd(2026, 9, 30), dd(2026, 10, 30), dd(2026, 11, 30)}, []Txn{extra(dd(2026, 11, 30), 8000)}, dd(2026, 11, 30), dd(2026, 12, 31), "14 Gehälter"},
		{"BE: 13th month Dec 22, salary Dec 31", lwd, lwdHist, []Txn{extra(dd(2026, 12, 22), 8000)}, dd(2026, 12, 22), dd(2026, 12, 31), "13th month"},
		{"NL: vakantiegeld (8%) paid separately May 15, salary May 25", m25, []time.Time{dd(2027, 2, 25), dd(2027, 3, 25), dd(2027, 4, 23)}, []Txn{extra(dd(2027, 5, 14), 7700)}, dd(2027, 5, 14), dd(2027, 5, 25), "holiday allowance"},
		{"NL: vakantiegeld with May salary, same day", m25, []time.Time{dd(2027, 2, 25), dd(2027, 3, 25), dd(2027, 4, 23), dd(2027, 5, 25)}, []Txn{extra(dd(2027, 5, 25), 7700)}, dd(2027, 5, 25), dd(2027, 6, 25), "holiday allowance"},
		{"ES: paga extra de verano June 20, salary June 30", lwd, []time.Time{dd(2027, 3, 31), dd(2027, 4, 30), dd(2027, 5, 31)}, []Txn{extra(dd(2027, 6, 18), 8000)}, dd(2027, 6, 18), dd(2027, 6, 30), "14 pagas"},
		{"PL: 28th, December pay early + bonus same day", m28, []time.Time{dd(2026, 9, 28), dd(2026, 10, 28), dd(2026, 11, 27), dd(2026, 12, 22)}, []Txn{extra(dd(2026, 12, 22), 4000)}, dd(2026, 12, 22), dd(2027, 1, 28), "this user + bonus"},
	}
	ok := 0
	for _, c := range cases {
		got, has := nextPayFor(c.inc, c.pays, c.other, c.today)
		res := "ok      "
		switch {
		case !has:
			res = "NONE    "
		case got.Before(c.want):
			res = "TOO SOON"
			t.Fail()
		case got.After(c.want):
			res = "LATE    "
		default:
			ok++
		}
		t.Logf("EU %s | %-56s | want %s got %s | %.0f days\n", res, c.name, c.want.Format("Jan 02"), got.Format("Jan 02"), got.Sub(c.want).Hours()/24)
	}
	t.Logf("EU %d/%d\n", ok, len(cases))
	if ok < 4 {
		t.Errorf("%d of %d EU cases exact unanswered, want at least 4", ok, len(cases))
	}
	ok = 0
	for _, c := range cases {
		var answered []Txn
		for _, o := range c.other {
			o.PayAnswer = AnsweredExtra
			answered = append(answered, o)
		}
		got, has := nextPayFor(c.inc, c.pays, answered, c.today)
		if has && got.Equal(c.want) {
			ok++
		} else {
			t.Logf("EU-ANSWERED miss | %-56s | want %s got %s\n", c.name, c.want.Format("Jan 02"), got.Format("Jan 02"))
		}
	}
	t.Logf("EU after the user answers 'extra': %d/%d\n", ok, len(cases))
	if ok != len(cases) {
		t.Errorf("answered 'extra': %d of %d exact, want all", ok, len(cases))
	}
}
