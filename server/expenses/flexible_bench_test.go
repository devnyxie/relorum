package expenses

import (
	"math"
	"slices"
	"testing"
	"time"

	"github.com/devnyxie/relorum/balance"
	"github.com/devnyxie/relorum/flexible"
	"github.com/devnyxie/relorum/flexible/bench"
)

// replayEstimator is the live replay floor on the bench, fed the way
// computeMoney feeds it: a daily balance history, tracked bills slower than
// monthly, and a typical month's spending.
func replayEstimator(k flexible.Known) (float64, bool) {
	if len(k.Txns) == 0 {
		return 0, false
	}
	return newDailyLedger(dailyHistory(k)).floor(k.Today, knownRareBills(k), typicalMonthOut(k))
}

func dailyHistory(k flexible.Known) []balance.Point {
	bal := k.Balance
	for _, t := range k.Txns {
		bal -= t.Amount
	}
	var out []balance.Point
	for _, t := range k.Txns {
		bal += t.Amount
		if n := len(out); n > 0 && out[n-1].Date.Equal(t.Date) {
			out[n-1].Balance = bal
			out[n-1].Net += t.Amount
			continue
		}
		out = append(out, balance.Point{Date: t.Date, Balance: bal, Net: t.Amount})
	}
	out[0].Net = 0
	return out
}

func knownRareBills(k flexible.Known) []rareBill {
	seen := map[string][]flexible.Txn{}
	for _, t := range k.Txns {
		if t.Bill != "" {
			seen[t.Bill] = append(seen[t.Bill], t)
		}
	}
	var out []rareBill
	for _, ts := range seen {
		if len(ts) < 2 {
			continue
		}
		var gaps []float64
		for i := 1; i < len(ts); i++ {
			gaps = append(gaps, ts[i].Date.Sub(ts[i-1].Date).Hours()/24)
		}
		slices.Sort(gaps)
		interval := gaps[len(gaps)/2]
		if interval > rareBillMinIntervalDays {
			out = append(out, rareBill{LastSeen: ts[len(ts)-1].Date, IntervalDays: int(interval + 0.5), Amount: -ts[len(ts)-1].Amount})
		}
	}
	return out
}

// typicalMonthOut is the median of complete calendar months' money out,
// standing in for medianMonthlySpend (only the payday threshold and the
// cushion use it).
func typicalMonthOut(k flexible.Known) float64 {
	months := map[time.Time]float64{}
	first := k.Txns[0].Date
	current := time.Date(k.Today.Year(), k.Today.Month(), 1, 0, 0, 0, 0, time.UTC)
	for _, t := range k.Txns {
		m := time.Date(t.Date.Year(), t.Date.Month(), 1, 0, 0, 0, 0, time.UTC)
		if t.Amount < 0 && m.Before(current) && !m.Before(first) {
			months[m] -= t.Amount
		}
	}
	var totals []float64
	for _, v := range months {
		totals = append(totals, v)
	}
	if len(totals) == 0 {
		return 0
	}
	slices.Sort(totals)
	return totals[len(totals)/2]
}

func TestBench_ReplayReproducesProd(t *testing.T) {
	s, err := bench.LoadFixture("../flexible/bench/testdata/real-account.csv")
	if err != nil {
		t.Fatal(err)
	}
	r := bench.Run(replayEstimator, s)
	last := r.Days[len(r.Days)-1]
	if !last.Date.Equal(time.Date(2026, 11, 3, 0, 0, 0, 0, time.UTC)) || math.Abs(last.Low-(-809.75)) > 0.005 {
		t.Errorf("%s: replay %.2f, prod showed −809.75 on Nov 3", last.Date.Format(time.DateOnly), last.Low)
	}
}

// The live replay's scores, for comparison: go test ./expenses -run Bench -v
func TestBench_ReplayBaseline(t *testing.T) {
	fixtures, err := bench.Fixtures("../flexible/bench/testdata")
	if err != nil {
		t.Fatal(err)
	}
	var rs []bench.Result
	for _, s := range append(fixtures, bench.Catalogue()...) {
		rs = append(rs, bench.Run(replayEstimator, s))
	}
	t.Log(bench.Report("Live replay floor (baseline)", rs))
}
