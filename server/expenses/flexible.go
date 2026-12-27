package expenses

import (
	"database/sql"
	"errors"
	"math"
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
	// MonthlyChange is how much the projected low moved since a month ago,
	// down included; nil until there was a projection then.
	MonthlyChange *float64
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
		change := p.Low - prior
		out.MonthlyChange = &change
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
	// ProjectedLow is exactly Balance, plus income_due and less bills_due
	// by LowDate, less EverydayByLow and MarginByLow.
	ProjectedLow  string `json:"projected_low"`
	Balance       string `json:"balance"`
	LowDate       string `json:"low_date"`
	LowDays       int    `json:"low_days"`
	EverydayByLow string `json:"everyday_by_low"`
	MarginByLow   string `json:"margin_by_low"`

	SetAside          string  `json:"set_aside"`
	Cushion           string  `json:"cushion"`
	AutoCushion       string  `json:"auto_cushion"`
	TypicalMonthSpend string  `json:"typical_month_spend"`
	AutoCushionShare  float64 `json:"auto_cushion_share"`
	CushionIsAuto     bool    `json:"cushion_is_auto"`
	ReadyNow          string  `json:"ready_now"`
	MonthlyChange     *string `json:"monthly_change"`
	// Next pay (null when none is due within the horizon), and the bills
	// and other income before it.
	NextPay     *string              `json:"next_pay"`
	BillsDue    []billDueResponse    `json:"bills_due"`
	BillsNotDue []billNotDueResponse `json:"bills_not_due"`
	IncomeDue   []incomeDueResponse  `json:"income_due"`
	DailyRate   string               `json:"daily_rate"`
	Everyday    everydayResponse     `json:"everyday"`
	// StaleSince is the last bank update (YYYY-MM-DD) when it is over
	// staleSyncDays old; null while fresh.
	StaleSince *string `json:"stale_since"`
	// EarlyPay asks whether pay that came well before its date was that
	// date's pay or extra; null when there's nothing to ask.
	EarlyPay *earlyPayResponse `json:"early_pay"`
	// PaydayMoved: recent pay keeps landing on this schedule instead of the
	// one set up.
	PaydayMoved *scheduleResponse `json:"payday_moved"`
}

type earlyPayResponse struct {
	IncomeID      string `json:"income_id"`
	TransactionID string `json:"transaction_id"`
	Date          string `json:"date"`
	Amount        string `json:"amount"`
	Due           string `json:"due"`
}

type scheduleResponse struct {
	Schedule   flexible.ScheduleKind `json:"schedule"`
	DayOfMonth *int                  `json:"day_of_month"`
	EveryDays  *int                  `json:"every_days"`
}

// everydayResponse is what the daily rate was measured from: money out over
// days, less what isn't everyday spending.
type everydayResponse struct {
	Days     int              `json:"days"`
	MoneyOut string           `json:"money_out"`
	Bills    string           `json:"bills"`
	Wishes   string           `json:"wishes"`
	Moved    string           `json:"moved"`
	OneOffs  []oneOffResponse `json:"one_offs"`
}

type oneOffResponse struct {
	Name   string `json:"name"`
	Date   string `json:"date"`
	Amount string `json:"amount"`
}

type incomeDueResponse struct {
	Name   string `json:"name"`
	Amount string `json:"amount"`
	Due    string `json:"due"`
}

type billNotDueResponse struct {
	Name string `json:"name"`
	// Next is when it's due again; null when it has no payment yet to
	// learn its amount from.
	Next *string `json:"next"`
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
	var change *string
	if f.MonthlyChange != nil {
		formatted := moneyfmt.FormatAmount(*f.MonthlyChange)
		change = &formatted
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
	incomeDue := make([]incomeDueResponse, len(p.OtherIncome))
	for i, inc := range p.OtherIncome {
		incomeDue[i] = incomeDueResponse{Name: inc.Name, Amount: moneyfmt.FormatAmount(inc.Amount), Due: inc.Due.Format(time.DateOnly)}
	}
	notDue := make([]billNotDueResponse, len(p.NotDue))
	for i, b := range p.NotDue {
		notDue[i] = billNotDueResponse{Name: f.BillNames[b.ID]}
		if !b.Next.IsZero() {
			d := b.Next.Format(time.DateOnly)
			notDue[i].Next = &d
		}
	}
	everydayByLow := p.DailyRate * float64(p.LowDays)
	return &flexibleResponse{
		ProjectedLow:      moneyfmt.FormatAmount(p.Low),
		Balance:           moneyfmt.FormatAmount(p.Balance),
		LowDate:           p.LowDate.Format(time.DateOnly),
		LowDays:           p.LowDays,
		EverydayByLow:     moneyfmt.FormatAmount(everydayByLow),
		MarginByLow:       moneyfmt.FormatAmount(marginByLow(p, everydayByLow)),
		SetAside:          moneyfmt.FormatAmount(f.SetAside),
		Cushion:           moneyfmt.FormatAmount(f.Cushion),
		AutoCushion:       moneyfmt.FormatAmount(f.AutoCushion),
		TypicalMonthSpend: moneyfmt.FormatAmount(f.TypicalMonthSpend),
		AutoCushionShare:  f.AutoCushionShare,
		CushionIsAuto:     f.CushionIsAuto,
		ReadyNow:          moneyfmt.FormatAmount(f.ReadyNow),
		MonthlyChange:     change,
		NextPay:           nextPay,
		BillsDue:          bills,
		BillsNotDue:       notDue,
		IncomeDue:         incomeDue,
		DailyRate:         moneyfmt.FormatAmount(p.DailyRate),
		Everyday:          newEverydayResponse(p.Everyday),
		StaleSince:        staleSince,
		EarlyPay:          newEarlyPayResponse(p.EarlyPay),
		PaydayMoved:       newScheduleResponse(p.PaydayMoved),
	}
}

// marginByLow is p.Margin as what's left of the other figures once each is
// rounded to cents, so the sum the app shows adds up exactly.
func marginByLow(p flexible.Projection, everydayByLow float64) float64 {
	margin := cents(p.Balance) - cents(everydayByLow) - cents(p.Low)
	for _, inc := range p.OtherIncome {
		if !inc.Due.After(p.LowDate) {
			margin += cents(inc.Amount)
		}
	}
	for _, b := range p.Bills {
		if !b.Due.After(p.LowDate) {
			margin -= cents(b.Amount)
		}
	}
	return float64(margin) / 100
}

func cents(v float64) int64 { return int64(math.Round(v * 100)) }

func newEverydayResponse(b flexible.EverydayBasis) everydayResponse {
	oneOffs := make([]oneOffResponse, len(b.OneOffs))
	for i, o := range b.OneOffs {
		oneOffs[i] = oneOffResponse{Name: o.Payee, Date: o.Date.Format(time.DateOnly), Amount: moneyfmt.FormatAmount(o.Amount)}
	}
	return everydayResponse{
		Days:     b.Days,
		MoneyOut: moneyfmt.FormatAmount(b.MoneyOut),
		Bills:    moneyfmt.FormatAmount(b.Bills),
		Wishes:   moneyfmt.FormatAmount(b.Wishes),
		Moved:    moneyfmt.FormatAmount(b.Moved),
		OneOffs:  oneOffs,
	}
}

func newEarlyPayResponse(e *flexible.EarlyPay) *earlyPayResponse {
	if e == nil || e.Txn == "" {
		return nil
	}
	return &earlyPayResponse{
		IncomeID:      e.Income,
		TransactionID: e.Txn,
		Date:          e.Date.Format(time.DateOnly),
		Amount:        moneyfmt.FormatAmount(e.Amount),
		Due:           e.Due.Format(time.DateOnly),
	}
}

func newScheduleResponse(s *flexible.Schedule) *scheduleResponse {
	if s == nil {
		return nil
	}
	out := &scheduleResponse{Schedule: s.Kind}
	switch s.Kind {
	case flexible.Monthly:
		out.DayOfMonth = &s.Day
	case flexible.EveryDays:
		out.EveryDays = &s.Every
	}
	return out
}
