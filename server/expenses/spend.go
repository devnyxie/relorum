package expenses

// spendLedger concentrates what GetExpensesSummary used to ask Postgres to
// filter/group/sum five separate ways, each restating the same join shape
// and internal-transfer exclusion by hand (that duplication is exactly how
// the internal-transfer bug happened - the same wrong assumption copy-
// pasted into every query). One query fetches every transaction a user has
// in a date window; everything else - sums, per-category and per-month
// breakdowns, the median "typical month," which transactions are a real
// move between the user's own accounts - is a pure function over the
// fetched rows, testable with plain slices and no database.
//
// The fetch window is sized to the widest range any caller needs
// (avgWindowStart..monthEnd in GetExpensesSummary), so one round trip
// replaces what used to be five.

import (
	"database/sql"
	"math"
	"slices"
	"sort"
	"time"

	"github.com/devnyxie/relorum/balance"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/moneyfmt"
	"github.com/devnyxie/relorum/scope"
	"github.com/devnyxie/relorum/wallet"
	"github.com/google/uuid"
)

type spendTx struct {
	accountID   uuid.UUID
	bookingDate time.Time
	category    string
	// amount is positive, less what refunds linked to it cover. For money
	// moved out, it's what's left once the money that came back cancelled it
	// (see settle).
	amount             float64
	creditDebit        string
	currency           string
	isInternalTransfer bool
	payee, series      string
	// name is what the transactions list calls it: the tracked item's name
	// first, else the merchant's.
	name string
	bill bool // a tracked bill owns it
	// adjustment: a stated cash balance changed beyond what was logged -
	// money into or out of cash, not a transaction.
	adjustment bool
}

type spendLedger struct {
	transactions []spendTx
}

// fetchSpendLedger loads every transaction (any direction, any category)
// on the scope's accounts booked in [from, to), each amount converted into
// the scope's currency at its booking date, and resolves isInternalTransfer
// against all of the user's own accounts - a move to another bank of
// theirs is still not spend. Changes to stated cash balances join them, and
// money moved is settled against money that came back, reaching
// wallet.ReachDays further back for it. Everything past this point -
// eligibility, aggregation, statistics - is pure Go; this is the only
// piece of the module that touches the database.
func (s *Service) fetchSpendLedger(sc scope.Scope, rates *fx.Table, from, to time.Time) (spendLedger, error) {
	ownIBANs, err := s.ownAccountIBANs(sc)
	if err != nil {
		return spendLedger{}, err
	}
	reach := from.AddDate(0, 0, -wallet.ReachDays)

	rows, err := s.DB.Query(
		`SELECT t.account_id, t.booking_date, COALESCE(t.category, 'Uncategorized'), t.amount - COALESCE(rt.amount, 0),
		        t.credit_debit, t.currency, t.debtor_iban, t.creditor_iban,
		        COALESCE(t.clean_merchant_name, t.counterparty_name, ''), COALESCE(t.series_id::text, ''),
		        COALESCE(
		          (SELECT NULLIF(ti.name, '') FROM item_events e JOIN tracked_items ti ON ti.id = e.item_id
		           WHERE e.transaction_id = t.id LIMIT 1),
		          NULLIF(t.clean_merchant_name, ''), t.counterparty_name, ''),
		        EXISTS (SELECT 1 FROM item_events e JOIN tracked_items ti ON ti.id = e.item_id
		                WHERE e.transaction_id = t.id AND ti.type IN ('subscription', 'obligation'))
		 FROM transactions t
		 LEFT JOIN refunded_totals rt ON rt.transaction_id = t.id
		 WHERE t.account_id = ANY($1::uuid[]) AND t.booking_date >= $2::date AND t.booking_date < $3::date`,
		uuidStrings(sc.IDs()), reach.Format("2006-01-02"), to.Format("2006-01-02"),
	)
	if err != nil {
		return spendLedger{}, err
	}
	defer rows.Close()

	var ledger spendLedger
	for rows.Next() {
		var tx spendTx
		var debtorIBAN, creditorIBAN sql.NullString
		if err := rows.Scan(&tx.accountID, &tx.bookingDate, &tx.category, &tx.amount,
			&tx.creditDebit, &tx.currency, &debtorIBAN, &creditorIBAN, &tx.payee, &tx.series, &tx.name, &tx.bill); err != nil {
			return spendLedger{}, err
		}
		rate, ok := rates.Rate(tx.currency, sc.Currency, tx.bookingDate)
		if !ok {
			continue
		}
		tx.amount *= rate
		tx.currency = sc.Currency
		tx.isInternalTransfer = isInternalTransfer(tx.accountID, debtorIBAN, creditorIBAN, ownIBANs)
		ledger.transactions = append(ledger.transactions, tx)
	}
	if err := rows.Err(); err != nil {
		return spendLedger{}, err
	}

	adjustments, err := balance.ManualAdjustments(s.DB, sc)
	if err != nil {
		return spendLedger{}, err
	}
	for _, a := range adjustments {
		if !inRange(a.Date, reach, to) {
			continue
		}
		rate, ok := rates.Rate(a.Currency, sc.Currency, a.Date)
		if !ok {
			continue
		}
		tx := spendTx{accountID: a.AccountID, bookingDate: dateOnly(a.Date), category: "Cash",
			amount: math.Abs(a.Amount) * rate, creditDebit: "CRDT", currency: sc.Currency, adjustment: true}
		if a.Amount < 0 {
			tx.creditDebit = "DBIT"
		}
		ledger.transactions = append(ledger.transactions, tx)
	}
	ledger.settle()
	ledger.transactions = slices.DeleteFunc(ledger.transactions, func(tx spendTx) bool {
		return !inRange(tx.bookingDate, from, to)
	})
	return ledger, nil
}

// settle leaves each money-moved debit at what the money that came back
// didn't cancel (wallet.Settle): lent and repaid is no spend, lent and
// partly repaid is the rest, in the debit's own category. Money that
// leaves as cash and isn't stated back was spent in cash.
func (l *spendLedger) settle() {
	var at []int
	var moves []wallet.Move
	for i, tx := range l.transactions {
		if tx.isInternalTransfer || tx.amount == 0 || wallet.KindOf(tx.category) == wallet.NotMoved {
			continue
		}
		amount := tx.amount
		if tx.creditDebit == "DBIT" {
			amount = -amount
		}
		at = append(at, i)
		moves = append(moves, wallet.Move{Date: tx.bookingDate, Amount: amount, Payee: tx.payee, Series: tx.series, Bill: tx.bill})
	}
	for k, left := range wallet.Settle(moves) {
		if tx := &l.transactions[at[k]]; tx.creditDebit == "DBIT" {
			tx.amount = -left
		}
	}
}

// ownAccountIBANs maps each of the user's own bank accounts - in any bank,
// not only the scope's - to its IBAN (accounts with no known IBAN are
// omitted - they can never be matched).
func (s *Service) ownAccountIBANs(sc scope.Scope) (map[uuid.UUID]string, error) {
	rows, err := s.DB.Query(
		`SELECT ba.id, ba.iban
		 FROM accounts ba
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND ba.iban IS NOT NULL`,
		sc.UserID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	ibans := map[uuid.UUID]string{}
	for rows.Next() {
		var accountID uuid.UUID
		var iban string
		if err := rows.Scan(&accountID, &iban); err != nil {
			return nil, err
		}
		ibans[accountID] = iban
	}
	return ibans, rows.Err()
}

// isInternalTransfer reports whether a transaction is a real movement
// between two of the SAME user's own tracked accounts, matched by IBAN -
// not anything the categorizer happens to label "Other"/"Debt & Loans" for
// other reasons (an opaque BLIK purchase, a loan installment, money sent
// to another person). ownIBANs is keyed by account ID specifically so this
// can skip the transaction's own account: a debit's debtor_iban is
// routinely its own account's IBAN (you're always the debtor on your own
// debit), so matching against your own account would flag every
// transaction as internal against itself.
func isInternalTransfer(accountID uuid.UUID, debtorIBAN, creditorIBAN sql.NullString, ownIBANs map[uuid.UUID]string) bool {
	for otherAccountID, iban := range ownIBANs {
		if otherAccountID == accountID {
			continue
		}
		if debtorIBAN.Valid && debtorIBAN.String == iban {
			return true
		}
		if creditorIBAN.Valid && creditorIBAN.String == iban {
			return true
		}
	}
	return false
}

func (tx spendTx) isEligibleSpend() bool {
	return tx.creditDebit == "DBIT" && !tx.isInternalTransfer && tx.amount > 0
}

func monthKey(t time.Time) string {
	return time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, t.Location()).Format("2006-01")
}

// inRange compares by calendar date only - year/month/day - ignoring
// time-of-day and timezone. tx.bookingDate is a DATE column (the driver
// returns it at UTC midnight); from/to are constructed in the caller's
// local zone (Warsaw, in GetExpensesSummary). Comparing them as raw
// instants would happen to work only because Poland's UTC offset never
// reaches 24h - correct today, but correct by luck, not by construction.
// Normalizing both sides to a calendar date first removes the dependency
// on that offset entirely, matching the zone-agnostic ::date comparison
// semantics of the SQL this module replaced.
func inRange(t, from, to time.Time) bool {
	d := dateOnly(t)
	return !d.Before(dateOnly(from)) && d.Before(dateOnly(to))
}

func dateOnly(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}

// monthTotals mirrors the old monthSpend query: the eligible-spend sum is
// scoped to real spend, but the transaction count intentionally considers
// every transaction in range regardless of direction or eligibility (count
// is used as an "any activity this month" gate for spendChangePct, not a
// spend measure).
func (l spendLedger) monthTotals(from, to time.Time) (spend float64, count int) {
	for _, tx := range l.transactions {
		if !inRange(tx.bookingDate, from, to) {
			continue
		}
		if !tx.adjustment {
			count++
		}
		if tx.isEligibleSpend() {
			spend += tx.amount
		}
	}
	return spend, count
}

// eligibleSpend sums real spend in [from, to) - internal transfers and
// credits excluded.
func (l spendLedger) eligibleSpend(from, to time.Time) float64 {
	var total float64
	for _, tx := range l.transactions {
		if inRange(tx.bookingDate, from, to) && tx.isEligibleSpend() {
			total += tx.amount
		}
	}
	return total
}

// firstFullMonth is where a comparison of months can start: a first sync
// reaches back a fixed number of days, so the earliest month often holds
// only its last few and would read as a cheap one. It stays when there's
// nothing else to compare this month with.
func (l spendLedger) firstFullMonth(w window) time.Time {
	const settledIn = 7
	first := w.monthStart
	for _, tx := range l.transactions {
		if tx.bookingDate.Before(first) {
			first = tx.bookingDate
		}
	}
	month := time.Date(first.Year(), first.Month(), 1, 0, 0, 0, 0, w.monthStart.Location())
	if first.Day() > settledIn && month.Before(w.prevMonthStart) {
		return month.AddDate(0, 1, 0)
	}
	return month
}

// byMonthAndCategory sums real spend per (month, category) for every
// calendar month in [from, to), always emitting exactly that many points in
// order - including a point with no categories for a month that happened to
// have zero eligible spend - rather than only emitting months that had a
// matching transaction. The old open-ended version silently shrank (or
// grew) whatever "last N months" the caller's title claimed to show,
// depending on which months happened to have data.
func (l spendLedger) byMonthAndCategory(from, to time.Time) []monthlyTrendPoint {
	from = dateOnly(from)
	to = dateOnly(to)

	var monthOrder []string
	for m := time.Date(from.Year(), from.Month(), 1, 0, 0, 0, 0, from.Location()); m.Before(to); m = m.AddDate(0, 1, 0) {
		monthOrder = append(monthOrder, monthKey(m))
	}

	type key struct{ month, category string }
	totals := map[key]float64{}
	categoriesByMonth := map[string][]string{}
	seenCategory := map[key]bool{}
	for _, tx := range l.transactions {
		if !inRange(tx.bookingDate, from, to) || !tx.isEligibleSpend() {
			continue
		}
		mk := monthKey(tx.bookingDate)
		k := key{mk, tx.category}
		if !seenCategory[k] {
			seenCategory[k] = true
			categoriesByMonth[mk] = append(categoriesByMonth[mk], tx.category)
		}
		totals[k] += tx.amount
	}

	points := make([]monthlyTrendPoint, 0, len(monthOrder))
	for _, mk := range monthOrder {
		cats := categoriesByMonth[mk]
		sort.Strings(cats)
		// ByCategory must be [] rather than a nil slice for a month with
		// zero eligible spend (e.g. no bank connected at all) - a nil
		// slice marshals to JSON null, which crashes the frontend's
		// `for (const c of point.by_category)` (see day-agenda-list.tsx's
		// wish_contributions fix for the same nil-slice pattern).
		point := monthlyTrendPoint{Month: mk, ByCategory: []categoryAmount{}}
		for _, cat := range cats {
			point.ByCategory = append(point.ByCategory, categoryAmount{
				Category: cat,
				Amount:   moneyfmt.FormatAmount(totals[key{mk, cat}]),
			})
		}
		points = append(points, point)
	}
	return points
}

// medianMonthlySpend finds the median of eligible spend over each complete
// calendar month in [windowStart, monthStart) - current month excluded, so
// "safe to spend" reflects a typical month. Median, not mean: with only a
// handful of months in the window, a single non-recurring large
// transaction (a one-time gift, a big refund) sits entirely inside one
// month's total and would otherwise drag a plain average toward it for as
// long as that month stays in the window - the median instead picks the
// middle month, so one atypical month can't outweigh the rest. Months
// with zero eligible spend must still count as $0 rather than vanish from
// the distribution - a silent all-cash or no-activity month would
// otherwise inflate the result. The window is clamped to when the user's
// own data actually begins (the earliest booking date anywhere in the
// ledger, any direction/category), so a new user doesn't get phantom
// pre-history zero months dragging the median down; since the ledger is
// only ever fetched from windowStart onward, an established user's true
// (earlier) start is irrelevant - windowStart is the correct clamp either
// way. windowMonths is how many months are actually in the window,
// surfaced so the tooltip is honest about the sample size.
func (l spendLedger) medianMonthlySpend(windowStart, monthStart time.Time) (median float64, windowMonths int) {
	return l.medianMonthlyTotals(windowStart, monthStart, func(tx spendTx) bool {
		return tx.isEligibleSpend()
	})
}

// medianMonthlyTotals finds the median of each complete calendar month's
// total in [windowStart, monthStart) - current month excluded - among
// transactions matching `include`. Median, not mean: with only a handful
// of months in the window, a single non-recurring large transaction (a
// one-time gift, a big refund) sits entirely inside one month's total and
// would otherwise drag a plain average toward it for as long as that
// month stays in the window - the median instead picks the middle month,
// so one atypical month can't outweigh the rest. Months with zero
// matching spend must still count as $0 rather than vanish from the
// distribution - a silent all-cash or no-activity month would otherwise
// inflate the result. The window is clamped to when the user's own data
// actually begins (the earliest booking date anywhere in the ledger, any
// direction/category/filter - a category-scoped call must not clamp to
// that category's own first appearance, or a category with no history yet
// this window would wrongly get phantom zero months only from the point
// the OTHER median already excluded); since the ledger is only ever
// fetched from windowStart onward, an established user's true (earlier)
// start is irrelevant - windowStart is the correct clamp either way.
// windowMonths is how many months are actually in the window, surfaced so
// the tooltip is honest about the sample size - it is the same for every
// `include` filter, since it's driven by the ledger's overall history, not
// the filtered subset's.
func (l spendLedger) medianMonthlyTotals(windowStart, monthStart time.Time, include func(spendTx) bool) (median float64, windowMonths int) {
	// Normalized once, up front, so every comparison below - against each
	// other and against tx.bookingDate (always UTC midnight, straight off
	// a DATE column) - is a plain calendar-date comparison regardless of
	// what zone the caller happened to construct windowStart/monthStart in
	// (Warsaw, in GetExpensesSummary). See inRange's comment for why
	// comparing raw instants across zones is fragile here.
	windowStart = dateOnly(windowStart)
	monthStart = dateOnly(monthStart)

	var historyStart time.Time
	for _, tx := range l.transactions {
		if historyStart.IsZero() || tx.bookingDate.Before(historyStart) {
			historyStart = tx.bookingDate
		}
	}
	if historyStart.IsZero() {
		return 0, 0
	}

	start := windowStart
	historyStartMonth := time.Date(historyStart.Year(), historyStart.Month(), 1, 0, 0, 0, 0, time.UTC)
	if historyStartMonth.After(start) {
		start = historyStartMonth
	}
	if !start.Before(monthStart) {
		return 0, 0
	}

	totals := map[string]float64{}
	for cur := start; cur.Before(monthStart); cur = cur.AddDate(0, 1, 0) {
		totals[monthKey(cur)] = 0
	}
	for _, tx := range l.transactions {
		if !include(tx) || !inRange(tx.bookingDate, start, monthStart) {
			continue
		}
		totals[monthKey(tx.bookingDate)] += tx.amount
	}

	values := make([]float64, 0, len(totals))
	for _, v := range totals {
		values = append(values, v)
	}
	sort.Float64s(values)
	return medianOf(values), len(values)
}

func medianOf(sorted []float64) float64 {
	n := len(sorted)
	if n == 0 {
		return 0
	}
	if n%2 == 1 {
		return sorted[n/2]
	}
	return (sorted[n/2-1] + sorted[n/2]) / 2
}
