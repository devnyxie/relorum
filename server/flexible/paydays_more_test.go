package flexible

import (
	"testing"
	"time"
)

// Paydays moving for good, seen one payment at a time, and the user's
// answer to "is this pay or extra?".
func TestPaydays_MovesAnswersSplits(t *testing.T) {
	m28 := Schedule{Kind: Monthly, Day: 28, Weekend: WeekendBefore}
	lwd := Schedule{Kind: LastWorkingDay}
	hist := []time.Time{dd(2026, 9, 28), dd(2026, 10, 28), dd(2026, 11, 27)}
	with := func(extra ...time.Time) []time.Time { return append(append([]time.Time{}, hist...), extra...) }
	type c struct {
		name  string
		s     Schedule
		pays  []time.Time
		other []Txn
		today time.Time
		want  time.Time
	}
	cases := []c{
		{"moved to 20th, 1st pay", m28, with(dd(2026, 12, 18)), nil, dd(2026, 12, 18), dd(2027, 1, 20)},
		{"moved to 20th, 2nd pay", m28, with(dd(2026, 12, 18), dd(2027, 1, 20)), nil, dd(2027, 1, 20), dd(2027, 2, 19)},
		{"moved to 5th (later), 1st pay", m28, with(dd(2027, 1, 5)), nil, dd(2027, 1, 5), dd(2027, 2, 5)},
		{"moved to 5th (later), 2nd pay", m28, with(dd(2027, 1, 5), dd(2027, 2, 5)), nil, dd(2027, 2, 5), dd(2027, 3, 5)},
		{"moved to 13th (half period), 2nd pay", m28, with(dd(2026, 12, 11), dd(2027, 1, 13)), nil, dd(2027, 1, 13), dd(2027, 2, 12)},
		{"ES 13th Dec 18, user said extra", lwd, []time.Time{dd(2026, 9, 30), dd(2026, 10, 30), dd(2026, 11, 30)}, []Txn{{Date: dd(2026, 12, 18), Amount: 8000, Series: "employer", PayAnswer: AnsweredExtra}}, dd(2026, 12, 18), dd(2026, 12, 31)},
		{"salary-sized bonus Dec 15, user said extra", m28, hist, []Txn{{Date: dd(2026, 12, 15), Amount: 8000, Series: "employer", PayAnswer: AnsweredExtra}}, dd(2026, 12, 15), dd(2026, 12, 28)},
		{"Dec 22 early + unlinked 8000 transfer Dec 20 (parents)", m28, with(dd(2026, 12, 22)), []Txn{{Date: dd(2026, 12, 20), Amount: 8000, Series: "parents"}}, dd(2026, 12, 22), dd(2027, 1, 28)},
		{"unlinked 8000 Dec 20 (parents), no pay yet", m28, hist, []Txn{{Date: dd(2026, 12, 20), Amount: 8000, Series: "parents"}}, dd(2026, 12, 20), dd(2026, 12, 28)},
		{"missed Dec pay, today Jan 3", m28, hist, nil, dd(2027, 1, 3), dd(2027, 1, 28)},
		{"pay split in two credits same day (4000+4000)", m28, hist, []Txn{{Date: dd(2026, 12, 28), Amount: 4000, Series: "employer"}, {Date: dd(2026, 12, 28), Amount: 4000, Series: "employer"}}, dd(2026, 12, 28), dd(2027, 1, 28)},
	}
	pass := 0
	for _, x := range cases {
		got, ok := nextPayFor(x.s, x.pays, x.other, x.today)
		res := "ok      "
		switch {
		case !ok:
			res = "NONE    "
		case got.Before(x.want):
			res = "TOO SOON"
			t.Fail()
		case got.After(x.want):
			res = "LATE    "
		default:
			pass++
		}
		t.Logf("MORE %s | %-58s | want %s got %s\n", res, x.name, x.want.Format("Jan 02"), got.Format("Jan 02"))
	}
	t.Logf("MORE %d/%d\n", pass, len(cases))
	if pass < 8 {
		t.Errorf("%d of %d exact, want at least 8", pass, len(cases))
	}
}
