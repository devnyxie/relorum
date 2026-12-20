package flexible_test

import (
	"strings"
	"testing"

	"github.com/devnyxie/relorum/flexible"
	"github.com/devnyxie/relorum/flexible/bench"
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
	realGate = bench.Gate{
		MinAnswered:       1,
		MaxOverRate:       0,
		MaxWorstOverShare: 0.05,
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
