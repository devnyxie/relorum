package expenses

// Two read models over the same bank data, kept apart on purpose:
//
//   - computeView is what the Expenses page shows for one scope - the
//     Overview (every bank) or one bank: spend, categories, trend and
//     balance, in that scope's currency.
//   - computeMoney is what the user has, every bank together in their
//     primary currency. Wishes and Flexible measure against it, so they
//     never depend on which bank tab is open.
//
// Both are independent of echo.Context, tested with a scope (or userID)
// and a reference time. They return typed values; formatting happens once,
// at the HTTP edge.

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"github.com/devnyxie/relorum/balance"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/moneyfmt"
	"github.com/devnyxie/relorum/scope"
	"github.com/google/uuid"
)

type expensesView struct {
	ThisMonthSpend float64
	SpendChangePct *float64
	CurrentBalance float64
	PendingAmount  float64
	Currency       string
	// Converted: some figures mix in another currency at reference rates.
	Converted bool
	// PrimaryRate converts the figures to the primary currency at today's
	// rate when they're in another; nil otherwise or when unrated.
	PrimaryRate *float64
	// SetAside is what open wishes hold on the scope's accounts.
	SetAside float64
	// ExcludedAccounts are in a currency no exchange rate covers, so they
	// can't be added to these figures.
	ExcludedAccounts int
	// HasTransactions is all-time (the scope has bank data at all);
	// MonthTransactionCount is this calendar month only. Conflating the two
	// made a new month with no sync yet look like "no bank connected".
	HasTransactions       bool
	MonthTransactionCount int
	MonthlyTrend          []monthlyTrendPoint
	BalanceHistory        []balancePoint
}

type window struct {
	monthStart, monthEnd, trendStart, avgStart, prevMonthStart, prevWindowEnd time.Time
}

func windowAt(now time.Time) window {
	w := window{monthStart: time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location())}
	w.monthEnd = w.monthStart.AddDate(0, 1, 0)
	w.trendStart = w.monthStart.AddDate(0, -11, 0)
	w.avgStart = w.monthStart.AddDate(0, -6, 0)
	w.prevMonthStart = w.monthStart.AddDate(0, -1, 0)
	w.prevWindowEnd = w.prevMonthStart.AddDate(0, 0, now.Day())
	if w.prevWindowEnd.After(w.monthStart) {
		w.prevWindowEnd = w.monthStart
	}
	return w
}

// viewLedger is the spending behind the Expenses page. Money that comes back
// cancels earlier spend, so everything on the page has to read this one window.
func (s *Service) viewLedger(ctx context.Context, sc scope.Scope, w window, today time.Time) (spendLedger, *fx.Table, error) {
	rates, err := s.ratesFor(ctx, sc, today, sc.Primary)
	if err != nil {
		return spendLedger{}, nil, fmt.Errorf("loading exchange rates: %w", err)
	}
	ledger, err := s.fetchSpendLedger(sc, rates, w.trendStart, w.monthEnd)
	if err != nil {
		return spendLedger{}, nil, fmt.Errorf("fetching spend ledger: %w", err)
	}
	return ledger, rates, nil
}

func (s *Service) computeView(ctx context.Context, sc scope.Scope, now time.Time) (expensesView, error) {
	w := windowAt(now)
	today := dateOnly(now)
	ledger, rates, err := s.viewLedger(ctx, sc, w, today)
	if err != nil {
		return expensesView{}, err
	}
	monthSpend, monthTransactionCount := ledger.monthTotals(w.monthStart, w.monthEnd)

	// Same-number-of-days-into-last-month spend, for an apples-to-apples
	// comparison instead of a partial month vs. a full one.
	prevPartialSpend := ledger.eligibleSpend(w.prevMonthStart, w.prevWindowEnd)
	var spendChangePct *float64
	if monthTransactionCount > 0 && prevPartialSpend > 0 {
		pct := (monthSpend - prevPartialSpend) / prevPartialSpend * 100
		spendChangePct = &pct
	}

	currentBalance, err := balance.Current(s.DB, sc, rates, today)
	if err != nil {
		return expensesView{}, fmt.Errorf("querying current balance: %w", err)
	}
	pendingAmount, err := balance.Pending(s.DB, sc, rates, today)
	if err != nil {
		return expensesView{}, fmt.Errorf("querying pending amount: %w", err)
	}
	history, err := balance.History(s.DB, sc, rates)
	if err != nil {
		return expensesView{}, fmt.Errorf("querying balance history: %w", err)
	}
	balanceHistory := make([]balancePoint, len(history))
	for i, p := range history {
		balanceHistory[i] = balancePoint{Date: p.Date.Format("2006-01-02"), Balance: moneyfmt.FormatAmount(p.Balance)}
	}
	hasTransactions, err := s.hasTransactions(sc)
	if err != nil {
		return expensesView{}, fmt.Errorf("querying transactions: %w", err)
	}

	setAside, err := s.Wishes.SetAside(ctx, sc, rates, today)
	if err != nil {
		return expensesView{}, fmt.Errorf("querying money set aside: %w", err)
	}
	var primaryRate *float64
	if sc.Currency != sc.Primary {
		if rate, ok := rates.Rate(sc.Currency, sc.Primary, today); ok {
			primaryRate = &rate
		}
	}

	return expensesView{
		PrimaryRate:           primaryRate,
		SetAside:              setAside,
		ThisMonthSpend:        monthSpend,
		SpendChangePct:        spendChangePct,
		CurrentBalance:        currentBalance,
		PendingAmount:         pendingAmount,
		Currency:              sc.Currency,
		Converted:             sc.Converted(),
		ExcludedAccounts:      len(sc.Excluded),
		HasTransactions:       hasTransactions,
		MonthTransactionCount: monthTransactionCount,
		MonthlyTrend:          ledger.byMonthAndCategory(ledger.firstFullMonth(w), w.monthEnd),
		BalanceHistory:        balanceHistory,
	}, nil
}

type money struct {
	CurrentBalance   float64
	PendingAmount    float64
	SetAside         float64
	Flexible         *flexibleSummary
	FlexibleStatus   flexibleStatus
	Currency         string
	Converted        bool
	ExcludedAccounts int
	HasTransactions  bool
}

func (s *Service) computeMoney(ctx context.Context, userID uuid.UUID, now time.Time) (money, error) {
	sc, err := scope.All(s.DB, userID)
	if err != nil {
		return money{}, fmt.Errorf("building scope: %w", err)
	}
	w := windowAt(now)
	today := dateOnly(now)
	customCushion, err := s.customCushion(userID)
	if err != nil {
		return money{}, fmt.Errorf("querying flexible cushion: %w", err)
	}
	extra := []string{}
	if customCushion != nil {
		extra = append(extra, customCushion.currency)
	}
	rates, err := s.ratesFor(ctx, sc, today, extra...)
	if err != nil {
		return money{}, fmt.Errorf("loading exchange rates: %w", err)
	}

	currentBalance, err := balance.Current(s.DB, sc, rates, today)
	if err != nil {
		return money{}, fmt.Errorf("querying current balance: %w", err)
	}
	pendingAmount, err := balance.Pending(s.DB, sc, rates, today)
	if err != nil {
		return money{}, fmt.Errorf("querying pending amount: %w", err)
	}
	ledger, err := s.fetchSpendLedger(sc, rates, w.avgStart, w.monthEnd)
	if err != nil {
		return money{}, fmt.Errorf("fetching spend ledger: %w", err)
	}
	// A typical month's total spend - the base of Flexible's automatic cushion.
	avgMonthlySpend, _ := ledger.medianMonthlySpend(w.avgStart, w.monthStart)

	// What open wishes set aside on these accounts (see server/wishes).
	setAside, err := s.Wishes.SetAside(ctx, sc, rates, today)
	if err != nil {
		return money{}, fmt.Errorf("querying money set aside: %w", err)
	}
	hasTransactions, err := s.hasTransactions(sc)
	if err != nil {
		return money{}, fmt.Errorf("querying transactions: %w", err)
	}
	in, err := s.flexibleKnown(sc, rates, today, currentBalance)
	if err != nil {
		return money{}, fmt.Errorf("reading what Flexible knows: %w", err)
	}
	status, flex := computeFlexible(in, setAside, avgMonthlySpend, customCushion.in(sc.Currency, rates, today))

	return money{
		CurrentBalance:   currentBalance,
		PendingAmount:    pendingAmount,
		SetAside:         setAside,
		Flexible:         flex,
		FlexibleStatus:   status,
		Currency:         sc.Currency,
		Converted:        sc.Converted(),
		ExcludedAccounts: len(sc.Excluded),
		HasTransactions:  hasTransactions,
	}, nil
}

// ratesFor covers every day the scope has data for, through today, in the
// scope's currencies and any extra ones.
func (s *Service) ratesFor(ctx context.Context, sc scope.Scope, today time.Time, extra ...string) (*fx.Table, error) {
	var first sql.NullTime
	if err := s.DB.QueryRow(
		`SELECT min(booking_date) FROM transactions WHERE account_id = ANY($1::uuid[])`,
		uuidStrings(sc.IDs()),
	).Scan(&first); err != nil {
		return nil, err
	}
	from := today
	if first.Valid && first.Time.Before(from) {
		from = first.Time
	}
	return s.FX.LoadTable(ctx, from, today, append(sc.Currencies(), extra...))
}

func (s *Service) hasTransactions(sc scope.Scope) (bool, error) {
	var ok bool
	err := s.DB.QueryRow(
		`SELECT EXISTS(SELECT 1 FROM transactions WHERE account_id = ANY($1::uuid[]))`,
		uuidStrings(sc.IDs()),
	).Scan(&ok)
	return ok, err
}

func uuidStrings(ids []uuid.UUID) []string {
	out := make([]string, len(ids))
	for i, id := range ids {
		out[i] = id.String()
	}
	return out
}
