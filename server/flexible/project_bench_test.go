package flexible_test

import (
	"strings"
	"testing"

	"github.com/devnyxie/relorum/flexible"
	"github.com/devnyxie/relorum/flexible/bench"
)

// The live replay floor scored (expenses TestBench_ReplayBaseline): over
// 4.9% · mean 0.18 m · worst under −1.78 m · 190 jumps settled, and an
// answer on 2% of the first 60 days. Each gate below beats that.
var (
	settledGate = bench.Gate{
		MinAnswered:       0.99,
		MaxOverRate:       0.03,
		MaxWorstOverShare: 0.7,
		MaxMeanErrShare:   0.15,
		MaxWrongZeroRate:  0.025,
		MaxJumps:          30,
	}
	coldGate = bench.Gate{
		MinAnswered:       0.85,
		MaxOverRate:       0.025,
		MaxWorstOverShare: 0.55,
		MaxMeanErrShare:   0.15,
		MaxWrongZeroRate:  0.02,
		MaxJumps:          15,
	}
	// Catches one account going badly wrong behind good averages. Looser
	// than the pooled gates: on one account a single expensive month moves
	// the rate by several points.
	scenarioGate = bench.Gate{
		MinAnswered:       0.99,
		MaxOverRate:       0.16,
		MaxWorstOverShare: 0.7,
		MaxMeanErrShare:   0.7,
		MaxWrongZeroRate:  0.7,
		MaxJumps:          5,
	}
	// The account that showed −809.75.
	realGate = bench.Gate{
		MinAnswered:       1,
		MaxOverRate:       0,
		MaxWorstOverShare: 0.05,
		MaxMeanErrShare:   0.10,
		MaxWrongZeroRate:  0,
		MaxJumps:          0,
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
