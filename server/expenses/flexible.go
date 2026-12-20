package expenses

import (
	"database/sql"
	"errors"
	"time"

	"github.com/devnyxie/relorum/flexible"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/moneyfmt"
	"github.com/google/uuid"
)

const (
	// autoCushionShare is the automatic safety margin: this fraction of a
	// typical month's spending stays in the account.
	autoCushionShare = 0.15

	flexibleTrendDays = 30

	// staleSyncDays: a bank update older than this is shown with the number;
	// banks post a day or two late, so younger is normal.
	staleSyncDays = 2
)

// flexibleStatus is whether Flexible has a number, and if not, why.
type flexibleStatus string

const (
	flexibleReady flexibleStatus = "ready"
	// flexibleNeedsSetup: no income in the setup, so no payday to project to.
	flexibleNeedsSetup flexibleStatus = "needs_setup"
	// flexibleNotEnoughHistory: under a week of spending to go by, or pay
	// with no schedule that hasn't come yet.
	flexibleNotEnoughHistory flexibleStatus = "not_enough_history"
)

// flexibleSummary is how much the user can set aside for a wish or savings
// without running short before payday: the lowest the balance is projected
// to go before the next pay (server/flexible), minus what wishes hold and
// the safety cushion. It's projected from the payday the user gave: that
// beat every inferred pay cycle in the flexible/bench backtests.
type flexibleSummary struct {
	Projection flexible.Projection
	// StaleSince is the last bank update when it is over staleSyncDays
	// old, zero otherwise: the number then describes that day, not today.
	StaleSince time.Time
	BillNames  map[string]string
	SetAside   float64
	Cushion    float64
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
	// there was a projection a month ago.
	MonthlyExtra  *float64
	LowIsDropping bool
}

// computeFlexible has a summary only when ready. customCushion nil means
// automatic.
func computeFlexible(in flexibleInput, setAside, avgMonthlySpend float64, customCushion *float64) (flexibleStatus, *flexibleSummary) {
	if len(in.known.Setup.Income) == 0 {
		return flexibleNeedsSetup, nil
	}
	p, ok := flexible.Explain(in.known)
	if !ok {
		return flexibleNotEnoughHistory, nil
	}

	autoCushion := autoCushionShare * avgMonthlySpend
	cushion := autoCushion
	isAuto := customCushion == nil
	if !isAuto {
		cushion = *customCushion
	}

	out := &flexibleSummary{
		Projection:        p,
		BillNames:         in.billNames,
		SetAside:          setAside,
		Cushion:           cushion,
		AutoCushion:       autoCushion,
		TypicalMonthSpend: avgMonthlySpend,
		AutoCushionShare:  autoCushionShare,
		CushionIsAuto:     isAuto,
		ReadyNow:          max(0, p.Low-setAside-cushion),
	}
	if synced := dateOnly(in.syncedAt); !in.syncedAt.IsZero() && synced.AddDate(0, 0, staleSyncDays).Before(in.today) {
		out.StaleSince = synced
	}
	if prior, ok := flexible.Project(in.known.AsOf(in.known.Today.AddDate(0, 0, -flexibleTrendDays))); ok {
		growth := p.Low - prior
		extra := max(0, growth)
		out.LowIsDropping = growth < 0
		out.MonthlyExtra = &extra
	}
	return flexibleReady, out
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
	SetAside          string  `json:"set_aside"`
	Cushion           string  `json:"cushion"`
	AutoCushion       string  `json:"auto_cushion"`
	TypicalMonthSpend string  `json:"typical_month_spend"`
	AutoCushionShare  float64 `json:"auto_cushion_share"`
	CushionIsAuto     bool    `json:"cushion_is_auto"`
	ReadyNow          string  `json:"ready_now"`
	MonthlyExtra      *string `json:"monthly_extra"`
	LowIsDropping     bool    `json:"low_is_dropping"`
	// The working: next pay (null when none is due within the horizon),
	// the bills before it, and everyday spending over the days until then.
	NextPay   *string           `json:"next_pay"`
	BillsDue  []billDueResponse `json:"bills_due"`
	DailyRate string            `json:"daily_rate"`
	Days      int               `json:"days"`
	// StaleSince is the last bank update (YYYY-MM-DD) when it is over
	// staleSyncDays old; null while fresh.
	StaleSince *string `json:"stale_since"`
}

type billDueResponse struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Amount string `json:"amount"`
	Due    string `json:"due"`
	// Tracked: a tracked item; otherwise a payment Flexible found
	// recurring in the bank data.
	Tracked bool `json:"tracked"`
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
	p := f.Projection
	var nextPay *string
	if !p.NextPay.IsZero() {
		d := p.NextPay.Format(time.DateOnly)
		nextPay = &d
	}
	var staleSince *string
	if !f.StaleSince.IsZero() {
		d := f.StaleSince.Format(time.DateOnly)
		staleSince = &d
	}
	bills := make([]billDueResponse, len(p.Bills))
	for i, b := range p.Bills {
		bills[i] = billDueResponse{ID: b.ID, Name: f.BillNames[b.ID], Amount: moneyfmt.FormatAmount(b.Amount), Due: b.Due.Format(time.DateOnly), Tracked: !b.Untracked}
	}
	return &flexibleResponse{
		ProjectedLow:      moneyfmt.FormatAmount(p.Low),
		SetAside:          moneyfmt.FormatAmount(f.SetAside),
		Cushion:           moneyfmt.FormatAmount(f.Cushion),
		AutoCushion:       moneyfmt.FormatAmount(f.AutoCushion),
		TypicalMonthSpend: moneyfmt.FormatAmount(f.TypicalMonthSpend),
		AutoCushionShare:  f.AutoCushionShare,
		CushionIsAuto:     f.CushionIsAuto,
		ReadyNow:          moneyfmt.FormatAmount(f.ReadyNow),
		MonthlyExtra:      extra,
		LowIsDropping:     f.LowIsDropping,
		NextPay:           nextPay,
		BillsDue:          bills,
		DailyRate:         moneyfmt.FormatAmount(p.DailyRate),
		Days:              p.Days,
		StaleSince:        staleSince,
	}
}
