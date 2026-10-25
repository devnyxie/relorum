package expenses

import (
	"database/sql"
	"errors"
	"time"

	"github.com/devnyxie/relorum/balance"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/moneyfmt"
	"github.com/google/uuid"
)

const (
	// autoCushionShare is the automatic safety margin: this fraction of a
	// typical month's spending stays in the account.
	autoCushionShare = 0.15

	flexibleTrendDays   = 30
	minFlexibleTrendAge = 2 * flexibleTrendDays
	hoursPerDay         = 24
)

// flexibleSummary is how much the user can move toward a goal or savings
// without running short before payday: how low a typical recent month would
// take the balance if it happened again from today (flexible_replay.go),
// minus what goals hold and the safety cushion. Why this replaced the
// 90-day low: docs/flexible-replay.md.
type flexibleSummary struct {
	ProjectedLow float64
	GoalsReserve float64
	Cushion      float64
	// AutoCushion is what "Automatic" gives, always populated so the UI can
	// show it even while a custom amount is in effect.
	AutoCushion float64
	// TypicalMonthSpend and AutoCushionShare explain AutoCushion to the user:
	// "15% of a typical month's spending".
	TypicalMonthSpend float64
	AutoCushionShare  float64
	CushionIsAuto     bool
	ReadyNow          float64
	// MonthlyExtra compares the projected low with a month ago; nil until
	// there's history enough for both.
	MonthlyExtra  *float64
	LowIsDropping bool
	HistoryDays   int
}

// computeFlexible returns nil until there's history enough to replay (two
// months). customCushion nil means automatic.
func computeFlexible(history []balance.Point, bills []rareBill, goalsReserve, avgMonthlySpend float64, customCushion *float64, now time.Time) *flexibleSummary {
	if len(history) < 2 {
		return nil
	}
	ledger := newDailyLedger(history)
	low, ok := ledger.floor(now, bills, avgMonthlySpend)
	if !ok {
		return nil
	}

	autoCushion := autoCushionShare * avgMonthlySpend
	cushion := autoCushion
	isAuto := customCushion == nil
	if !isAuto {
		cushion = *customCushion
	}

	readyNow := low - goalsReserve - cushion
	if readyNow < 0 {
		readyNow = 0
	}

	spanDays := int(history[len(history)-1].Date.Sub(history[0].Date).Hours() / hoursPerDay)
	out := &flexibleSummary{
		ProjectedLow:      low,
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
		if prior, ok := ledger.floor(now.AddDate(0, 0, -flexibleTrendDays), bills, avgMonthlySpend); ok {
			growth := low - prior
			extra := 0.0
			if growth > 0 {
				extra = growth
			} else if growth < 0 {
				out.LowIsDropping = true
			}
			out.MonthlyExtra = &extra
		}
	}
	return out
}

// cushion is the amount the user chose to keep back, in the currency they
// chose it in; nil when they left it on automatic.
type cushion struct {
	amount   float64
	currency string
}

func (s *Service) customCushion(userID uuid.UUID) (*cushion, error) {
	var c cushion
	err := s.DB.QueryRow("SELECT amount, currency FROM flexible_cushions WHERE user_id=$1", userID).Scan(&c.amount, &c.currency)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &c, nil
}

// in is the cushion in currency at today's rate; nil (automatic) when no
// rate covers it.
func (c *cushion) in(currency string, rates *fx.Table, today time.Time) *float64 {
	if c == nil {
		return nil
	}
	rate, ok := rates.Rate(c.currency, currency, today)
	if !ok {
		return nil
	}
	v := c.amount * rate
	return &v
}

type flexibleResponse struct {
	ProjectedLow      string  `json:"projected_low"`
	GoalsReserve      string  `json:"goals_reserve"`
	Cushion           string  `json:"cushion"`
	AutoCushion       string  `json:"auto_cushion"`
	TypicalMonthSpend string  `json:"typical_month_spend"`
	AutoCushionShare  float64 `json:"auto_cushion_share"`
	CushionIsAuto     bool    `json:"cushion_is_auto"`
	ReadyNow          string  `json:"ready_now"`
	MonthlyExtra      *string `json:"monthly_extra"`
	LowIsDropping     bool    `json:"low_is_dropping"`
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
		ProjectedLow:      moneyfmt.FormatAmount(f.ProjectedLow),
		GoalsReserve:      moneyfmt.FormatAmount(f.GoalsReserve),
		Cushion:           moneyfmt.FormatAmount(f.Cushion),
		AutoCushion:       moneyfmt.FormatAmount(f.AutoCushion),
		TypicalMonthSpend: moneyfmt.FormatAmount(f.TypicalMonthSpend),
		AutoCushionShare:  f.AutoCushionShare,
		CushionIsAuto:     f.CushionIsAuto,
		ReadyNow:          moneyfmt.FormatAmount(f.ReadyNow),
		MonthlyExtra:      extra,
		LowIsDropping:     f.LowIsDropping,
		HistoryDays:       f.HistoryDays,
	}
}
