package bench

import (
	"errors"
	"io/fs"
	"math"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"testing"
	"time"

	"github.com/devnyxie/relorum/flexible"
)

func d(m time.Month, day int) time.Time { return time.Date(2026, m, day, 0, 0, 0, 0, time.UTC) }

// open 1,000; −100 a day; +2,000 pay on Jan 10 and Feb 10.
func sawtooth() Scenario {
	s := Scenario{Name: "sawtooth", Open: 1000}
	for day := d(1, 1); !day.After(d(2, 20)); day = day.AddDate(0, 0, 1) {
		s.Txns = append(s.Txns, Entry{Txn: flexible.Txn{Date: day, Amount: -100}})
		if day.Day() == 10 {
			s.Txns = append(s.Txns, Entry{Txn: flexible.Txn{Date: day, Amount: 2000, Income: "salary"}})
		}
	}
	return s
}

func dayOf(t *testing.T, r Result, date time.Time) Day {
	t.Helper()
	for _, x := range r.Days {
		if x.Date.Equal(date) {
			return x
		}
	}
	t.Fatalf("no day %s", date.Format(time.DateOnly))
	return Day{}
}

func TestRun_TruthIsTheLowBeforeTheNextIncome(t *testing.T) {
	r := Run(func(flexible.Known) (float64, bool) { return 0, true }, sawtooth())

	// Jan 5 ends at 500; the low is Jan 9's 100, the day before pay.
	if got := dayOf(t, r, d(1, 5)); !got.Scored || got.Truth != 100 {
		t.Errorf("Jan 5: truth %.0f scored %v, want 100 true", got.Truth, got.Scored)
	}
	// Payday itself counts toward the next cycle: 2,000 then down to Feb 9.
	if got := dayOf(t, r, d(1, 10)); got.Truth != 2000-100*30 {
		t.Errorf("Jan 10: truth %.0f, want %d", got.Truth, 2000-100*30)
	}
	// No pay after Feb 10 within the history: not scored.
	if got := dayOf(t, r, d(2, 15)); got.Scored {
		t.Error("Feb 15 has no next income in the history, so it can't be scored")
	}
	if got := dayOf(t, r, d(1, 10)); got.Quiet {
		t.Error("payday isn't quiet")
	}
}

func TestRun_EstimatorSeesOnlyThePast(t *testing.T) {
	s := sawtooth()
	Run(func(k flexible.Known) (float64, bool) {
		want := s.Open
		for _, x := range k.Txns {
			if x.Date.After(k.Today) {
				t.Fatalf("%s: saw a transaction from %s", k.Today.Format(time.DateOnly), x.Date.Format(time.DateOnly))
			}
			want += x.Amount
		}
		if math.Abs(k.Balance-want) > 1e-6 {
			t.Fatalf("%s: balance %.2f, transactions add to %.2f", k.Today.Format(time.DateOnly), k.Balance, want)
		}
		return 0, true
	}, s)
}

// An estimator that knows the future must score perfectly, and one that
// promises the whole balance must be caught over-promising.
func TestMetrics_OracleIsPerfectAndGreedIsCaught(t *testing.T) {
	s := sawtooth()
	truth := map[time.Time]float64{}
	for _, x := range Run(func(flexible.Known) (float64, bool) { return 0, true }, s).Days {
		truth[x.Date] = x.Truth
	}
	oracle := Run(func(k flexible.Known) (float64, bool) { return truth[k.Today], true }, s).Cold()
	if oracle.Days == 0 || oracle.MeanAbsErr != 0 || oracle.OverRate != 0 {
		t.Errorf("oracle scored %+v", oracle)
	}

	greedy := Overall([]Metrics{
		Run(func(k flexible.Known) (float64, bool) { return k.Balance, true }, s).Cold(),
	})
	if greedy.OverRate < 0.6 {
		t.Errorf("promising the whole balance over-promised on only %.0f%% of days", greedy.OverRate*100)
	}
	if fails := (Gate{MaxOverRate: 0.05, MaxWorstOverShare: 1, MaxMeanErrShare: 1, MaxWrongZeroRate: 1, MaxJumps: 100}).Check(greedy); len(fails) == 0 {
		t.Error("gate let the greedy estimator through")
	}
}

// A payment its owner never tracked reaches the estimator unlabelled, yet
// it is still a recurring payment to the bench: due, so no jump.
func TestRun_UntrackedBillIsHiddenYetDue(t *testing.T) {
	s := sawtooth()
	for _, m := range []time.Month{1, 2} {
		s.Txns = append(s.Txns, Entry{Txn: flexible.Txn{Date: d(m, 15), Amount: -500, Bill: "loan"}, Untracked: true})
	}
	slices.SortStableFunc(s.Txns, func(a, b Entry) int { return a.Date.Compare(b.Date) })
	r := Run(func(k flexible.Known) (float64, bool) {
		for _, x := range k.Txns {
			if x.Bill != "" {
				t.Fatalf("the estimator saw the untracked bill on %s", x.Date.Format(time.DateOnly))
			}
		}
		return 0, true
	}, s)
	if got := dayOf(t, r, d(1, 15)); got.Quiet || got.Scheduled != 0 {
		t.Errorf("first payment: quiet %v scheduled %.0f, want an event with nothing due", got.Quiet, got.Scheduled)
	}
	if got := dayOf(t, r, d(2, 15)); !got.Quiet || got.Scheduled != -500 {
		t.Errorf("second payment: quiet %v scheduled %.0f, want quiet with -500 due", got.Quiet, got.Scheduled)
	}
	if s.MonthSpend() > 100*30.4+1 {
		t.Errorf("month spend %.0f counts the loan", s.MonthSpend())
	}
}

// Low moving by exactly what a due payment took is no jump; moving by it
// again on top is.
func TestMetrics_JumpsCountPaymentsThatWereDue(t *testing.T) {
	r := Result{MonthSpend: 1000, Days: []Day{
		{Low: 5000, Balance: 9000, OK: true, Quiet: true},
		{Low: 5000, Balance: 6000, OK: true, Quiet: true, Scheduled: -3000},
		{Low: 3000, Balance: 3000, OK: true, Quiet: true, Scheduled: -3000},
	}}
	if got := r.Settled().Jumps; got != 1 {
		t.Errorf("%d jumps, want 1", got)
	}
}

func TestFixture_LabelsWhatTheAppDidNotKnow(t *testing.T) {
	path := filepath.Join(t.TempDir(), "x.csv")
	os.WriteFile(path, []byte("open,100\nincome,salary,monthly,28,friday_before\nuntracked,loan\n2026-01-02,-50,bill:loan\n2026-01-03,-900,oneoff\n2026-01-04,-9,bill:rent\n"), 0o600)
	s, err := LoadFixture(path)
	if err != nil {
		t.Fatal(err)
	}
	if !s.Txns[0].Untracked || !s.Txns[1].OneOff || s.Txns[2].Untracked {
		t.Errorf("labels: %+v", s.Txns)
	}
}

func TestFixture_RealAccountIsConsistent(t *testing.T) {
	s, err := LoadFixture("testdata/private/real-account.csv")
	if errors.Is(err, fs.ErrNotExist) {
		t.Skip("recorded histories stay out of the repo (testdata/private)")
	}
	if err != nil {
		t.Fatal(err)
	}
	if len(s.Txns) != 448 || s.Open != 2136.30 {
		t.Fatalf("got %d transactions opening at %.2f", len(s.Txns), s.Open)
	}
	var paid []time.Time
	for _, x := range s.Txns {
		if x.Income == "salary" {
			paid = append(paid, x.Date)
		}
	}
	// The stated setup must describe the salary that really arrived.
	due := s.Setup.Income[0].Schedule.Dates(s.Txns[0].Date, s.Txns[len(s.Txns)-1].Date)
	if !reflect.DeepEqual(paid, due) {
		t.Errorf("salary arrived %v, setup says %v", paid, due)
	}
	// Ends where prod did on Nov 3: rent just paid.
	bal := s.Open
	for _, x := range s.Txns {
		bal += x.Amount
	}
	if math.Abs(bal-(7035.75+250)) > 0.005 {
		t.Errorf("closing balance %.2f, prod had 7,035.75 + 250 cash", bal)
	}
}

func TestCatalogue_IsDeterministicAndLabelled(t *testing.T) {
	a, b := Catalogue(), Catalogue()
	if !reflect.DeepEqual(a, b) {
		t.Fatal("the catalogue differs between builds")
	}
	if len(a) != len(shapes)*catalogueSeeds {
		t.Fatalf("got %d scenarios", len(a))
	}
	for _, s := range a {
		incomes := 0
		for i, x := range s.Txns {
			if i > 0 && x.Date.Before(s.Txns[i-1].Date) {
				t.Fatalf("%s: transactions out of order", s.Name)
			}
			if x.Income != "" {
				incomes++
			}
		}
		if incomes < 4 {
			t.Errorf("%s: only %d incomes", s.Name, incomes)
		}
		if s.MonthSpend() <= 0 {
			t.Errorf("%s: no spending", s.Name)
		}
		bal := s.Open
		for _, x := range s.Txns {
			if bal += x.Amount; bal < -0.005 {
				t.Errorf("%s: overdrawn on %s", s.Name, x.Date.Format(time.DateOnly))
				break
			}
		}
	}
}
