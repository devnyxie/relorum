package bench

import (
	"fmt"
	"math"
)

// Thresholds that turn errors into counts, as shares of a typical month's
// everyday spending (Scenario.MonthSpend) so they mean the same on any
// account.
const (
	// cushionShare of a month's money out is the automatic cushion: an
	// answer above the truth by more than that over-promises (Scenario.Cushion).
	cushionShare = 0.15
	// freeShare: the truth leaves at least this much free.
	freeShare = 0.25
	// jumpShare: a move this big on a quiet day is a jump.
	jumpShare = 0.15
)

// Metrics sum up a set of scored days. Amounts are in the scenario's
// currency; the *Share fields divide by a typical month's spending.
type Metrics struct {
	Days       int     // scored days
	Answered   float64 // share of them with an answer
	MeanAbsErr float64
	// WorstOver: largest over-promise on a foreseeable day, 0 when none.
	WorstOver  float64
	WorstUnder float64 // largest under-statement, ≤ 0
	// OverRate: foreseeable days the answer over-promised, as a share of
	// answered foreseeable days. Moving that amount would really overdraw.
	OverRate float64
	// SurpriseRate: answered days with an unforeseeable event ahead
	// (Day.Surprise); SurpriseOverRate: how many of those over-promised.
	SurpriseRate, SurpriseOverRate float64
	// WrongZeroRate: days showing nothing while at least freeShare of a
	// month was really free.
	WrongZeroRate float64
	// Jumps: quiet days where the answer moved, beyond what the balance
	// itself moved less the recurring payments that were due, by more
	// than jumpShare.
	Jumps int

	MeanAbsErrShare, WorstOverShare, WorstUnderShare float64
}

// Cold and Settled split a run at ColdStartDays.
func (r Result) Cold() Metrics    { return r.metrics(func(d Day) bool { return d.Cold }) }
func (r Result) Settled() Metrics { return r.metrics(func(d Day) bool { return !d.Cold }) }

func (r Result) metrics(keep func(Day) bool) Metrics {
	var m Metrics
	answered, over, wrongZero, surprises, surpriseOver := 0, 0, 0, 0, 0
	sumAbs := 0.0
	var prev *Day
	for i := range r.Days {
		d := r.Days[i]
		// Spending today lowers the low by as much, and a payment that was
		// due not at all: only the rest is a jump.
		if d.OK && prev != nil && prev.OK && d.Quiet && keep(d) &&
			math.Abs((d.Low-prev.Low)-(d.Balance-prev.Balance-d.Scheduled)) > jumpShare*r.MonthSpend {
			m.Jumps++
		}
		prev = &r.Days[i]
		if !d.Scored || !keep(d) {
			continue
		}
		m.Days++
		if !d.OK {
			continue
		}
		answered++
		e := d.Err()
		sumAbs += math.Abs(e)
		m.WorstUnder = math.Min(m.WorstUnder, e)
		isOver := e > r.Cushion
		if d.Surprise {
			surprises++
			if isOver {
				surpriseOver++
			}
		} else {
			m.WorstOver = math.Max(m.WorstOver, e)
			if isOver {
				over++
			}
		}
		if d.Low <= 0 && d.Truth >= freeShare*r.MonthSpend {
			wrongZero++
		}
	}
	if m.Days > 0 {
		m.Answered = float64(answered) / float64(m.Days)
	}
	if answered > 0 {
		m.MeanAbsErr = sumAbs / float64(answered)
		m.WrongZeroRate = float64(wrongZero) / float64(answered)
		m.SurpriseRate = float64(surprises) / float64(answered)
	}
	if foreseeable := answered - surprises; foreseeable > 0 {
		m.OverRate = float64(over) / float64(foreseeable)
	}
	if surprises > 0 {
		m.SurpriseOverRate = float64(surpriseOver) / float64(surprises)
	}
	if r.MonthSpend > 0 {
		m.MeanAbsErrShare = m.MeanAbsErr / r.MonthSpend
		m.WorstOverShare = m.WorstOver / r.MonthSpend
		m.WorstUnderShare = m.WorstUnder / r.MonthSpend
	}
	return m
}

// Gate is the most a run may get wrong; every limit applies, so zero means none allowed.
type Gate struct {
	MinAnswered       float64
	MaxOverRate       float64
	MaxWorstOverShare float64
	MaxMeanErrShare   float64
	MaxWrongZeroRate  float64
	MaxJumps          int
}

// Check lists what m breaks; empty when it passes.
func (g Gate) Check(m Metrics) []string {
	var out []string
	fail := func(format string, args ...any) { out = append(out, fmt.Sprintf(format, args...)) }
	if m.Answered < g.MinAnswered {
		fail("answered %.0f%% of days, need %.0f%%", m.Answered*100, g.MinAnswered*100)
	}
	if m.OverRate > g.MaxOverRate {
		fail("over-promised on %.1f%% of days, max %.1f%%", m.OverRate*100, g.MaxOverRate*100)
	}
	if m.WorstOverShare > g.MaxWorstOverShare {
		fail("worst over-promise %.0f%% of a month, max %.0f%%", m.WorstOverShare*100, g.MaxWorstOverShare*100)
	}
	if m.MeanAbsErrShare > g.MaxMeanErrShare {
		fail("mean error %.0f%% of a month, max %.0f%%", m.MeanAbsErrShare*100, g.MaxMeanErrShare*100)
	}
	if m.WrongZeroRate > g.MaxWrongZeroRate {
		fail("showed nothing while money was free on %.1f%% of days, max %.1f%%", m.WrongZeroRate*100, g.MaxWrongZeroRate*100)
	}
	if m.Jumps > g.MaxJumps {
		fail("%d jumps on quiet days, max %d", m.Jumps, g.MaxJumps)
	}
	return out
}
