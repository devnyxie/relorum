package flexible_test

import (
	"fmt"
	"strings"
	"testing"

	"github.com/devnyxie/relorum/flexible"
	"github.com/devnyxie/relorum/flexible/bench"
	"github.com/devnyxie/relorum/wallet"
)

// Amounts are shares of a month's everyday spending, and over-promising is
// beating the real low by more than the automatic cushion (bench.Scenario).
// Set Dec 20, 2026, when the bench learned to see payments nobody tracked
// and accounts that stay in surplus: today's Project, with untracked bills
// scheduled, plus a little headroom. Only ever tightened.
var (
	settledGate = bench.Gate{
		MinAnswered:       0.99,
		MaxOverRate:       0.025,
		MaxWorstOverShare: 1.1,
		MaxMeanErrShare:   0.23,
		MaxWrongZeroRate:  0.04,
		MaxJumps:          100,
	}
	coldGate = bench.Gate{
		MinAnswered:       0.85,
		MaxOverRate:       0.02,
		MaxWorstOverShare: 0.85,
		MaxMeanErrShare:   0.28,
		MaxWrongZeroRate:  0.06,
		MaxJumps:          125,
	}
	// Catches one account going badly wrong behind good averages. Looser
	// than the pooled gates: on one account a single expensive month moves
	// the rate by several points. The freelancer sets the error limits.
	scenarioGate = bench.Gate{
		MinAnswered:       0.99,
		MaxOverRate:       0.16,
		MaxWorstOverShare: 1.1,
		MaxMeanErrShare:   1.15,
		MaxWrongZeroRate:  0.75,
		MaxJumps:          8,
	}
	// Recorded real accounts (testdata/private, only where they exist).
	// Worst over: in 2026-12, a first transfer to someone new two days
	// ahead; money from friends no longer widens the margin by chance.
	realGate = bench.Gate{
		MinAnswered:       1,
		MaxOverRate:       0,
		MaxWorstOverShare: 0.10,
		MaxMeanErrShare:   0.18,
		MaxWrongZeroRate:  0,
		MaxJumps:          1,
	}
)

func benchScenarios(t *testing.T) []bench.Scenario {
	t.Helper()
	fixtures, err := bench.Fixtures("bench/testdata")
	if err != nil {
		t.Fatal(err)
	}
	return append(fixtures, bench.Catalogue()...)
}

// go test ./flexible -run Bench -v prints the full table.
func TestBench_Project(t *testing.T) {
	var rs []bench.Result
	var cold, settled []bench.Metrics
	for _, s := range benchScenarios(t) {
		r := bench.Run(flexible.Project, s)
		rs = append(rs, r)
		if len(s.Setup.Income) == 0 {
			if m := r.Settled(); m.Answered != 0 {
				t.Errorf("%s: no setup, yet answered %.0f%% of days", s.Name, m.Answered*100)
			}
			continue
		}
		cold, settled = append(cold, r.Cold()), append(settled, r.Settled())
		gate := scenarioGate
		if strings.HasPrefix(s.Name, "real-") {
			gate = realGate
		}
		check(t, s.Name+" · settled", gate, r.Settled())
	}
	check(t, "all · first 60 days", coldGate, bench.Overall(cold))
	check(t, "all · settled", settledGate, bench.Overall(settled))
	t.Log(bench.Report("Project", rs))
}

func check(t *testing.T, name string, g bench.Gate, m bench.Metrics) {
	t.Helper()
	for _, f := range g.Check(m) {
		t.Errorf("%s: %s", name, f)
	}
}

// beforeMoves is Project as it was before money moved was netted: no
// transaction known as moved, and changes to a cash balance not seen at all.
func beforeMoves(k flexible.Known) (float64, bool) {
	var txns []flexible.Txn
	for _, t := range k.Txns {
		if t.Move == wallet.Cash && t.Series == "" {
			continue
		}
		t.Move = wallet.NotMoved
		txns = append(txns, t)
	}
	k.Txns = txns
	return flexible.Project(k)
}

// Each money-move case must move the answer about as far as it moves the
// real low, and together they must beat the model before netting by far.
func TestBench_MoneyMoves(t *testing.T) {
	// Pay filed as a transfer and missing from the setup sets the mean
	// limit; the first payment of a new standing order looks like a
	// one-off, which sets the over-promise limit.
	const maxMean, maxWorstOver = 0.09, 0.5
	var b strings.Builder
	fmt.Fprintf(&b, "\n%-46s %-38s %16s %16s\n", "money moved (error in m: mean / worst over)", "should", "before", "after")
	totalBefore, totalAfter := 0.0, 0.0
	for i := range bench.MoveCases {
		c := &bench.MoveCases[i]
		bm, bw := bench.MoveEffect(beforeMoves, c)
		am, aw := bench.MoveEffect(flexible.Project, c)
		totalBefore, totalAfter = totalBefore+bm, totalAfter+am
		fmt.Fprintf(&b, "%-46s %-38s %7.3f / %6.3f %7.3f / %6.3f\n", c.Name, c.Expect, bm, bw, am, aw)
		if am > maxMean || aw > maxWorstOver {
			t.Errorf("%s: mean %.3f m, worst over %.3f m (max %.2f, %.2f)", c.Name, am, aw, maxMean, maxWorstOver)
		}
	}
	fmt.Fprintf(&b, "%-85s %16.3f %16.3f\n", "total", totalBefore, totalAfter)
	if totalAfter > 0.45*totalBefore {
		t.Errorf("together %.2f m against %.2f m before netting", totalAfter, totalBefore)
	}
	t.Log(b.String())
}
