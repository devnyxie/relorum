package bench

import (
	"fmt"
	"math"
	"strings"
)

// Overall pools many runs' metrics: each rate weighted by the days it is a
// rate of, the worst cases as the worst of any. Amounts are shares of a
// month, since currencies and account sizes differ.
func Overall(ms []Metrics) Metrics {
	var o Metrics
	answered, foreseeable, surprising := 0.0, 0.0, 0.0
	for _, m := range ms {
		o.Days += m.Days
		a := m.Answered * float64(m.Days)
		s := m.SurpriseRate * a
		answered, foreseeable, surprising = answered+a, foreseeable+a-s, surprising+s
		o.OverRate += m.OverRate * (a - s)
		o.SurpriseOverRate += m.SurpriseOverRate * s
		o.WrongZeroRate += m.WrongZeroRate * a
		o.MeanAbsErrShare += m.MeanAbsErrShare * a
		o.WorstOverShare = math.Max(o.WorstOverShare, m.WorstOverShare)
		o.WorstUnderShare = math.Min(o.WorstUnderShare, m.WorstUnderShare)
		o.Jumps += m.Jumps
	}
	if o.Days > 0 {
		o.Answered = answered / float64(o.Days)
	}
	if answered > 0 {
		o.SurpriseRate = surprising / answered
		o.WrongZeroRate /= answered
		o.MeanAbsErrShare /= answered
	}
	if foreseeable > 0 {
		o.OverRate /= foreseeable
	}
	if surprising > 0 {
		o.SurpriseOverRate /= surprising
	}
	return o
}

// Report is a plain-text table: one line per run, settled days, then the
// pooled cold-start and settled figures.
func Report(title string, rs []Result) string {
	var b strings.Builder
	fmt.Fprintf(&b, "\n%s\n", title)
	header := fmt.Sprintf("%-40s %5s %6s %7s %9s %9s %9s %6s %5s %6s %7s", "scenario (settled days)", "days", "answer", "over%", "worst+ m", "mean± m", "worst− m", "zero%", "jumps", "surp%", "s.over%")
	rule := strings.Repeat("─", len([]rune(header)))
	fmt.Fprintln(&b, header)
	fmt.Fprintln(&b, rule)
	var cold, settled []Metrics
	for _, r := range rs {
		c, s := r.Cold(), r.Settled()
		cold, settled = append(cold, c), append(settled, s)
		fmt.Fprintln(&b, row(r.Scenario, s))
	}
	fmt.Fprintln(&b, rule)
	fmt.Fprintln(&b, row("ALL · first 60 days", Overall(cold)))
	fmt.Fprintln(&b, row("ALL · settled", Overall(settled)))
	fmt.Fprintln(&b, "m = share of a typical month's everyday spending (no recurring payments or one-offs); over% = foreseeable days spending what Flexible shows would overdraw (beat the real low by more than its cushion);")
	fmt.Fprintln(&b, "surp% = days with something unforeseeable ahead (first bill payment, one-off, missed pay); s.over% = how many of those over-promised")
	return b.String()
}

func row(name string, m Metrics) string {
	if len([]rune(name)) > 40 {
		name = string([]rune(name)[:39]) + "…"
	}
	return fmt.Sprintf("%-40s %5d %5.0f%% %6.1f%% %9.2f %9.2f %9.2f %5.1f%% %5d %5.1f%% %6.1f%%",
		name, m.Days, m.Answered*100, m.OverRate*100, m.WorstOverShare, m.MeanAbsErrShare, m.WorstUnderShare, m.WrongZeroRate*100, m.Jumps, m.SurpriseRate*100, m.SurpriseOverRate*100)
}
