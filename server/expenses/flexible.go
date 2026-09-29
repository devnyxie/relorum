package expenses

import (
	"database/sql"
	"time"

	"github.com/devnyxie/relorum/balance"
	"github.com/devnyxie/relorum/moneyfmt"
	"github.com/google/uuid"
)

const (
	// autoCushionShare is the automatic safety margin: this fraction of a
	// typical month's spending stays in the account.
	autoCushionShare = 0.15

	flexibleFloorDays   = 90
	flexibleTrendDays   = 30
	minFlexibleHistory  = 14
	minFlexibleTrendAge = 2 * flexibleTrendDays
	hoursPerDay         = 24
)

// flexibleSummary is how much the user can move toward a goal or savings
// without running short. Nothing here is projected - it is the lowest
// balance the account has actually reached, minus what is already spoken
// for.
//
// Why rolling lows and not "balance now minus balance at the start": a
// pay cycle makes two single days incomparable (that version gave -2,520
// per month the day before payday and +477 on payday from the same
// account). A trailing window that spans a full cycle always contains that
// cycle's low, so the answer does not depend on the day it is viewed.
//
// Known gap: a 90-day low can look healthier than reality if no
// quarterly or annual bill landed in the window.
type flexibleSummary struct {
	LowestBalance float64
	GoalsReserve  float64
	Cushion       float64
	// AutoCushion is what "Automatic" gives, always populated so the UI can
	// show it even while a custom amount is in effect.
	AutoCushion float64
	// TypicalMonthSpend and AutoCushionShare explain AutoCushion to the user:
	// "15% of a typical month's spending".
	TypicalMonthSpend float64
	AutoCushionShare  float64
	CushionIsAuto     bool
	ReadyNow          float64
	// MonthlyExtra is nil until there are two non-overlapping 30-day windows
	// (60+ days of history) to compare.
	MonthlyExtra     *float64
	LowestIsDropping bool
	HistoryDays      int
}

// computeFlexible returns nil when there is not enough history (under two
// weeks) for the lowest balance to mean anything. customCushion nil means
// automatic.
func computeFlexible(history []balance.Point, goalsReserve, avgMonthlySpend float64, customCushion *float64, now time.Time) *flexibleSummary {
	if len(history) < 2 {
		return nil
	}
	spanDays := int(history[len(history)-1].Date.Sub(history[0].Date).Hours() / hoursPerDay)
	if spanDays < minFlexibleHistory {
		return nil
	}

	lowest, ok := lowestBalance(history, now, flexibleFloorDays)
	if !ok {
		return nil
	}

	autoCushion := autoCushionShare * avgMonthlySpend
	cushion := autoCushion
	isAuto := customCushion == nil
	if !isAuto {
		cushion = *customCushion
	}

	readyNow := lowest - goalsReserve - cushion
	if readyNow < 0 {
		readyNow = 0
	}

	out := &flexibleSummary{
		LowestBalance:     lowest,
		GoalsReserve:      goalsReserve,
		Cushion:           cushion,
		AutoCushion:       autoCushion,
		TypicalMonthSpend: avgMonthlySpend,
		AutoCushionShare:  autoCushionShare,
		CushionIsAuto:     isAuto,
		ReadyNow:          readyNow,
		HistoryDays:       spanDays,
	}

	if spanDays >= minFlexibleTrendAge {
		trendAgo := now.AddDate(0, 0, -flexibleTrendDays)
		current, okNow := lowestBalance(history, now, flexibleTrendDays)
		prior, okPrior := lowestBalance(history, trendAgo, flexibleTrendDays)
		if okNow && okPrior {
			growth := current - prior
			extra := 0.0
			if growth > 0 {
				extra = growth
			} else if growth < 0 {
				out.LowestIsDropping = true
			}
			out.MonthlyExtra = &extra
		}
	}
	return out
}

// lowestBalance is the lowest end-of-day balance in (end - windowDays, end].
func lowestBalance(history []balance.Point, end time.Time, windowDays int) (float64, bool) {
	start := end.AddDate(0, 0, -windowDays)
	var lowest float64
	found := false
	for _, p := range history {
		if !p.Date.After(start) || p.Date.After(end) {
			continue
		}
		if !found || p.Balance < lowest {
			lowest = p.Balance
			found = true
		}
	}
	return lowest, found
}

// customCushion is the amount the user chose to keep back, or nil when they
// left it on automatic.
func (s *Service) customCushion(userID uuid.UUID) (*float64, error) {
	var amount sql.NullFloat64
	if err := s.DB.QueryRow("SELECT flexible_cushion FROM users WHERE id=$1", userID).Scan(&amount); err != nil {
		return nil, err
	}
	if !amount.Valid {
		return nil, nil
	}
	return &amount.Float64, nil
}

type flexibleResponse struct {
	LowestBalance     string  `json:"lowest_balance"`
	GoalsReserve      string  `json:"goals_reserve"`
	Cushion           string  `json:"cushion"`
	AutoCushion       string  `json:"auto_cushion"`
	TypicalMonthSpend string  `json:"typical_month_spend"`
	AutoCushionShare  float64 `json:"auto_cushion_share"`
	CushionIsAuto     bool    `json:"cushion_is_auto"`
	ReadyNow          string  `json:"ready_now"`
	MonthlyExtra      *string `json:"monthly_extra"`
	LowestIsDropping  bool    `json:"lowest_is_dropping"`
	HistoryDays       int     `json:"history_days"`
}

func newFlexibleResponse(f *flexibleSummary) *flexibleResponse {
	if f == nil {
		return nil
	}
	var extra *string
	if f.MonthlyExtra != nil {
		formatted := moneyfmt.FormatAmount(*f.MonthlyExtra)
		extra = &formatted
	}
	return &flexibleResponse{
		LowestBalance:     moneyfmt.FormatAmount(f.LowestBalance),
		GoalsReserve:      moneyfmt.FormatAmount(f.GoalsReserve),
		Cushion:           moneyfmt.FormatAmount(f.Cushion),
		AutoCushion:       moneyfmt.FormatAmount(f.AutoCushion),
		TypicalMonthSpend: moneyfmt.FormatAmount(f.TypicalMonthSpend),
		AutoCushionShare:  f.AutoCushionShare,
		CushionIsAuto:     f.CushionIsAuto,
		ReadyNow:          moneyfmt.FormatAmount(f.ReadyNow),
		MonthlyExtra:      extra,
		LowestIsDropping:  f.LowestIsDropping,
		HistoryDays:       f.HistoryDays,
	}
}
