// Package balance owns "what is this user's balance": right now, over time,
// how much of it is on hold, and how much wishes set aside. It's a leaf - plain functions over
// *sql.DB, depending on nothing else in this module - so server/wishes
// (deposit guardrail) and server/expenses (summary) share one definition
// without importing each other.
//
// History is reconstructed from transactions.balance_after_amount in
// ledger order (booking_date, then day_seq - see sequence.go). Current
// prefers that same reconstruction so the headline number and the chart's
// last point can never disagree; the bank's own reported balance
// (bank_account_balances) is a cross-check and the fallback for an account
// with no usable transactions. A manual account's balance is what the user
// last stated (account_balance_entries).
//
// Every figure covers a scope's accounts in the scope's currency: each
// account's own amounts are converted at the day they stand for (History:
// every day; Current and Pending: today), so a total across currencies moves
// with exchange rates even on a day without transactions.
package balance

import (
	"cmp"
	"database/sql"
	"log"
	"math"
	"slices"
	"sort"
	"time"

	"github.com/devnyxie/relorum/scope"
	"github.com/google/uuid"
)

// Rates converts between currencies on a day (fx.Table).
type Rates interface {
	Rate(from, to string, day time.Time) (float64, bool)
}

// inScope converts an account's amount on day into the scope's currency;
// ok is false for an account outside the scope or a currency no rate covers.
func inScope(s scope.Scope, rates Rates, accountID uuid.UUID, amount float64, day time.Time) (float64, bool) {
	currency, ok := s.CurrencyOf(accountID)
	if !ok {
		return 0, false
	}
	rate, ok := rates.Rate(currency, s.Currency, day)
	return amount * rate, ok
}

// bookedSQL is IsBooked as a predicate on a transactions alias `t`.
const bookedSQL = `(t.status IS NULL OR t.status IN ('', 'BOOK'))`

// IsBooked reports whether a transaction's raw ISO 20022 status counts as
// settled. status stays an unconstrained varchar (see 00005_bank_sync.sql),
// so this can't enumerate every pending code a bank might send; it fails
// safe instead - only an absent status or BOOK is settled, any other code
// (PDNG, INFO, something new) is excluded from balance reads, because a
// pending row's balance_after_amount must never become a balance anchor.
// Absent counts as settled: a bank that omits the field doesn't report
// pending entries at all.
func IsBooked(status *string) bool {
	return status == nil || *status == "" || *status == "BOOK"
}

// Point is the scope's summed balance at the end of a day.
type Point struct {
	Date    time.Time
	Balance float64
	// Net is the day's money in or out: each account's own-currency change
	// since its previous point, converted at that day's rate. Unlike the
	// change in Balance it holds no exchange-rate moves. 0 on the first point.
	Net float64
}

// Current returns the balance across the scope's accounts, worth today.
func Current(db *sql.DB, s scope.Scope, rates Rates, today time.Time) (float64, error) {
	balances, err := ByAccount(db, s)
	if err != nil {
		return 0, err
	}
	var total float64
	for accountID, amount := range balances {
		if v, ok := inScope(s, rates, accountID, amount, today); ok {
			total += v
		}
	}
	return total, nil
}

// ByAccount is each of the scope's accounts' balance in its own currency:
// after its last settled transaction, else the bank's reported booked
// balance, else - for a manual account - the one last stated. An account
// with none of these is absent.
func ByAccount(db *sql.DB, s scope.Scope) (map[uuid.UUID]float64, error) {
	out, err := latestBalances(db, s)
	if err != nil {
		return nil, err
	}
	reported, err := reportedBookedBalances(db, s)
	if err != nil {
		return nil, err
	}
	for accountID, rep := range reported {
		if bal, ok := out[accountID]; !ok {
			out[accountID] = rep
		} else if math.Abs(rep-bal) > 0.005 {
			log.Printf("balance: account %s reconstructs to %.2f but the bank reports %.2f booked", accountID, bal, rep)
		}
	}
	stated, err := statedBalances(db, s)
	if err != nil {
		return nil, err
	}
	for _, p := range stated {
		out[p.AccountID] = p.Balance
	}
	return out, nil
}

// History returns one point per day on which any account's balance was
// recorded, oldest first, each the sum across accounts of their latest
// known balance at or before that day, converted at that day's rate.
func History(db *sql.DB, s scope.Scope, rates Rates) ([]Point, error) {
	rows, err := db.Query(
		`SELECT DISTINCT ON (t.account_id, t.booking_date)
		        t.account_id, t.booking_date, t.balance_after_amount
		 FROM transactions t
		 WHERE t.account_id = ANY($1::uuid[]) AND t.balance_after_amount IS NOT NULL AND `+bookedSQL+`
		   AND t.booking_date IS NOT NULL
		 ORDER BY t.account_id, t.booking_date, `+ledgerInDayDesc,
		uuidStrings(s.IDs()),
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var points []accountDay
	for rows.Next() {
		var p accountDay
		if err := rows.Scan(&p.AccountID, &p.Date, &p.Balance); err != nil {
			return nil, err
		}
		points = append(points, p)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	stated, err := statedHistory(db, s)
	if err != nil {
		return nil, err
	}
	points = append(points, stated...)
	return mergeAccountHistories(points, func(accountID uuid.UUID, amount float64, day time.Time) float64 {
		v, _ := inScope(s, rates, accountID, amount, day)
		return v
	}), nil
}

// Pending is how much of the scope's booked balance is currently on hold
// (card authorisations and the like): booked minus available, summed over
// accounts where the bank reports both and available is the lower one.
func Pending(db *sql.DB, s scope.Scope, rates Rates, today time.Time) (float64, error) {
	rows, err := db.Query(
		`SELECT b.account_id, b.balance_type, b.amount
		 FROM bank_account_balances b
		 WHERE b.account_id = ANY($1::uuid[]) AND b.balance_type IN ('ITBD', 'ITAV', 'CLBD', 'CLAV')`,
		uuidStrings(s.IDs()),
	)
	if err != nil {
		return 0, err
	}
	defer rows.Close()

	byAccount := map[uuid.UUID]map[string]float64{}
	for rows.Next() {
		var accountID uuid.UUID
		var kind string
		var amount float64
		if err := rows.Scan(&accountID, &kind, &amount); err != nil {
			return 0, err
		}
		if byAccount[accountID] == nil {
			byAccount[accountID] = map[string]float64{}
		}
		byAccount[accountID][kind] = amount
	}
	if err := rows.Err(); err != nil {
		return 0, err
	}

	var total float64
	for accountID, kinds := range byAccount {
		if v, ok := inScope(s, rates, accountID, onHold(kinds), today); ok {
			total += v
		}
	}
	return total, nil
}

// SetAsideByAccount is what open wishes hold on each of the scope's
// accounts, in the account's own currency (account_set_aside).
func SetAsideByAccount(db *sql.DB, s scope.Scope) (map[uuid.UUID]float64, error) {
	rows, err := db.Query(
		`SELECT account_id, amount FROM account_set_aside WHERE account_id = ANY($1::uuid[])`,
		uuidStrings(s.IDs()),
	)
	if err != nil {
		return nil, err
	}
	return scanAccountBalances(rows)
}

// SetAside is what open wishes hold across the scope's accounts, worth today.
// Each account's share stays in its own currency, so with no conversion
// involved it never moves on its own.
func SetAside(db *sql.DB, s scope.Scope, rates Rates, today time.Time) (float64, error) {
	held, err := SetAsideByAccount(db, s)
	if err != nil {
		return 0, err
	}
	var total float64
	for accountID, amount := range held {
		if v, ok := inScope(s, rates, accountID, amount, today); ok {
			total += v
		}
	}
	return total, nil
}

// Ledger order: booking_date, then day_seq (see sequence.go). COALESCE keeps
// a not-yet-sequenced row deterministic instead of NULL-sorting to an end.
const (
	ledgerDesc      = `t.booking_date DESC, COALESCE(t.day_seq, 0) DESC, t.id DESC`
	ledgerInDayDesc = `COALESCE(t.day_seq, 0) DESC, t.id DESC`
)

func onHold(kinds map[string]float64) float64 {
	for _, pair := range [][2]string{{"ITBD", "ITAV"}, {"CLBD", "CLAV"}} {
		booked, okB := kinds[pair[0]]
		available, okA := kinds[pair[1]]
		if okB && okA {
			return math.Max(0, booked-available)
		}
	}
	return 0
}

func latestBalances(db *sql.DB, s scope.Scope) (map[uuid.UUID]float64, error) {
	rows, err := db.Query(
		`SELECT DISTINCT ON (t.account_id) t.account_id, t.balance_after_amount
		 FROM transactions t
		 WHERE t.account_id = ANY($1::uuid[]) AND t.balance_after_amount IS NOT NULL AND `+bookedSQL+`
		   AND t.booking_date IS NOT NULL
		 ORDER BY t.account_id, `+ledgerDesc,
		uuidStrings(s.IDs()),
	)
	if err != nil {
		return nil, err
	}
	return scanAccountBalances(rows)
}

// reportedBookedBalances is the bank's own booked figure per account:
// closing booked where reported, else interim booked.
func reportedBookedBalances(db *sql.DB, s scope.Scope) (map[uuid.UUID]float64, error) {
	rows, err := db.Query(
		`SELECT b.account_id, b.balance_type, b.amount
		 FROM bank_account_balances b
		 WHERE b.account_id = ANY($1::uuid[]) AND b.balance_type IN ('CLBD', 'ITBD')`,
		uuidStrings(s.IDs()),
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	byAccount := map[uuid.UUID]map[string]float64{}
	for rows.Next() {
		var accountID uuid.UUID
		var kind string
		var amount float64
		if err := rows.Scan(&accountID, &kind, &amount); err != nil {
			return nil, err
		}
		if byAccount[accountID] == nil {
			byAccount[accountID] = map[string]float64{}
		}
		byAccount[accountID][kind] = amount
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	out := make(map[uuid.UUID]float64, len(byAccount))
	for accountID, kinds := range byAccount {
		if v, ok := kinds["CLBD"]; ok {
			out[accountID] = v
		} else {
			out[accountID] = kinds["ITBD"]
		}
	}
	return out, nil
}

// statedBalances is each manual account's balance now: its manualHistory's
// last point.
func statedBalances(db *sql.DB, s scope.Scope) ([]accountDay, error) {
	history, err := statedHistory(db, s)
	if err != nil {
		return nil, err
	}
	latest := map[uuid.UUID]accountDay{}
	for _, p := range history {
		if cur, ok := latest[p.AccountID]; !ok || p.Date.After(cur.Date) {
			latest[p.AccountID] = p
		}
	}
	out := make([]accountDay, 0, len(latest))
	for _, p := range latest {
		out = append(out, p)
	}
	return out, nil
}

// statedHistory is each manual account's end-of-day balance on every day
// the user stated it or logged a transaction (manualHistory).
func statedHistory(db *sql.DB, s scope.Scope) ([]accountDay, error) {
	var manual []uuid.UUID
	for _, a := range s.Accounts {
		if a.Manual {
			manual = append(manual, a.ID)
		}
	}
	return manualHistories(db, manual)
}

// ManualDay is a manual account's balance at the end of a day.
type ManualDay struct {
	Date    time.Time
	Balance float64
}

// ManualHistory is one manual account's end-of-day balances, oldest first.
// The caller has checked the account is the user's and manual.
func ManualHistory(db *sql.DB, accountID uuid.UUID) ([]ManualDay, error) {
	points, err := manualHistories(db, []uuid.UUID{accountID})
	if err != nil {
		return nil, err
	}
	sort.Slice(points, func(i, j int) bool { return points[i].Date.Before(points[j].Date) })
	out := make([]ManualDay, len(points))
	for i, p := range points {
		out[i] = ManualDay{Date: p.Date, Balance: p.Balance}
	}
	return out, nil
}

func manualHistories(db *sql.DB, manual []uuid.UUID) ([]accountDay, error) {
	entries, logged, err := queryManual(db, manual)
	if err != nil {
		return nil, err
	}
	var out []accountDay
	for _, id := range manual {
		out = append(out, manualHistory(id, entries[id], logged[id])...)
	}
	return out, nil
}

// queryManual is each manual account's stated balances and logged
// transactions.
func queryManual(db *sql.DB, manual []uuid.UUID) (stated, logged map[uuid.UUID][]manualMove, err error) {
	if len(manual) == 0 {
		return nil, nil, nil
	}
	ids := uuidStrings(manual)
	stated, err = queryManualMoves(db,
		`SELECT account_id, recorded_on, amount, created_at FROM account_balance_entries WHERE account_id = ANY($1::uuid[])`, ids)
	if err != nil {
		return nil, nil, err
	}
	logged, err = queryManualMoves(db,
		`SELECT account_id, booking_date, CASE WHEN credit_debit = 'CRDT' THEN amount ELSE -amount END, created_at
		 FROM transactions WHERE account_kind = 'manual' AND account_id = ANY($1::uuid[])`, ids)
	return stated, logged, err
}

// Adjustment is a change in a manual account's balance that nothing logged
// explains: the user counted their cash and it was different. In its
// account's currency.
type Adjustment struct {
	AccountID uuid.UUID
	Currency  string
	Date      time.Time
	Amount    float64
}

// ManualAdjustments are the scope's manual accounts' adjustments, oldest
// first. With them a manual account moves money like any other: a cash
// balance raised after an ATM withdrawal is money in, lowered after a
// deposit or a week of cash spending money out.
func ManualAdjustments(db *sql.DB, s scope.Scope) ([]Adjustment, error) {
	currency := map[uuid.UUID]string{}
	var manual []uuid.UUID
	for _, a := range s.Accounts {
		if a.Manual {
			manual = append(manual, a.ID)
			currency[a.ID] = a.Currency
		}
	}
	stated, logged, err := queryManual(db, manual)
	if err != nil {
		return nil, err
	}
	var out []Adjustment
	for _, id := range manual {
		for _, m := range adjustments(stated[id], logged[id]) {
			out = append(out, Adjustment{AccountID: id, Currency: currency[id], Date: m.Date, Amount: m.Amount})
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Date.Before(out[j].Date) })
	return out, nil
}

// adjustments are what each stated balance after the first changed beyond
// the one before it and what was logged in between. The first statement is
// where the account starts, not a change.
func adjustments(stated, logged []manualMove) []manualMove {
	stated = slices.Clone(stated)
	slices.SortFunc(stated, func(a, b manualMove) int {
		return cmp.Or(a.Date.Compare(b.Date), a.Entered.Compare(b.Entered))
	})
	var out []manualMove
	for i := 1; i < len(stated); i++ {
		prev, s := stated[i-1], stated[i]
		change := s.Amount - prev.Amount
		for _, t := range logged {
			if covers(s, t) && !covers(prev, t) {
				change -= t.Amount
			}
		}
		if math.Abs(change) >= 0.005 {
			out = append(out, manualMove{Date: s.Date, Amount: change, Entered: s.Entered})
		}
	}
	return out
}

// covers: t is already in the statement s - dated before it, or on its day
// and entered before it.
func covers(s, t manualMove) bool {
	return t.Date.Before(s.Date) || (t.Date.Equal(s.Date) && !t.Entered.After(s.Entered))
}

// manualMove is a stated balance (Amount is the balance) or a logged
// transaction (Amount is its signed change), with when it was entered.
type manualMove struct {
	Date    time.Time
	Amount  float64
	Entered time.Time
}

func queryManualMoves(db *sql.DB, query string, ids []string) (map[uuid.UUID][]manualMove, error) {
	rows, err := db.Query(query, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[uuid.UUID][]manualMove{}
	for rows.Next() {
		var id uuid.UUID
		var m manualMove
		if err := rows.Scan(&id, &m.Date, &m.Amount, &m.Entered); err != nil {
			return nil, err
		}
		out[id] = append(out[id], m)
	}
	return out, rows.Err()
}

// manualHistory is a manual account's end-of-day balance on each day it
// was stated or a transaction was logged. A stated balance is the truth
// on its day: it already includes every transaction dated before it, and
// those on its day entered before it; later ones move it. Before the first
// statement, the balance is worked back from it.
func manualHistory(accountID uuid.UUID, stated, logged []manualMove) []accountDay {
	if len(stated) == 0 {
		return nil
	}
	sort.Slice(stated, func(i, j int) bool { return stated[i].Date.Before(stated[j].Date) })
	balanceAt := func(day time.Time) float64 {
		i := sort.Search(len(stated), func(i int) bool { return stated[i].Date.After(day) }) - 1
		if i < 0 {
			first, bal := stated[0], stated[0].Amount
			for _, t := range logged {
				if t.Date.After(day) && covers(first, t) {
					bal -= t.Amount
				}
			}
			return bal
		}
		s, bal := stated[i], stated[i].Amount
		for _, t := range logged {
			if !covers(s, t) && !t.Date.After(day) {
				bal += t.Amount
			}
		}
		return bal
	}
	days := map[time.Time]bool{}
	for _, m := range stated {
		days[m.Date] = true
	}
	for _, m := range logged {
		days[m.Date] = true
	}
	out := make([]accountDay, 0, len(days))
	for d := range days {
		out = append(out, accountDay{AccountID: accountID, Date: d, Balance: balanceAt(d), Stated: true})
	}
	return out
}

func scanAccountBalances(rows *sql.Rows) (map[uuid.UUID]float64, error) {
	defer rows.Close()
	out := map[uuid.UUID]float64{}
	for rows.Next() {
		var accountID uuid.UUID
		var bal float64
		if err := rows.Scan(&accountID, &bal); err != nil {
			return nil, err
		}
		out[accountID] = bal
	}
	return out, rows.Err()
}

type accountDay struct {
	AccountID uuid.UUID
	Date      time.Time
	Balance   float64
	// Stated: a manual account's balance, assumed to hold before the first
	// time it was stated - nothing is known to have changed it.
	Stated bool
}

// mergeAccountHistories turns per-account end-of-day balances into one
// summed series. On a day when only some accounts moved, the others carry
// their last known balance forward - re-valued at that day's rate by
// convert. With several accounts it starts on their common start, the
// first day every one has a balance: before it, a sum would leave a bank
// out, and the day it joins would read as its whole balance arriving. A
// stated balance never delays that start; it reaches back to it instead.
func mergeAccountHistories(points []accountDay, convert func(accountID uuid.UUID, amount float64, day time.Time) float64) []Point {
	byAccount := map[uuid.UUID][]accountDay{}
	for _, p := range points {
		byAccount[p.AccountID] = append(byAccount[p.AccountID], p)
	}
	var start time.Time
	for _, series := range byAccount {
		sort.Slice(series, func(i, j int) bool { return series[i].Date.Before(series[j].Date) })
		if !series[0].Stated && series[0].Date.After(start) {
			start = series[0].Date
		}
	}
	dateSet := map[time.Time]struct{}{}
	for _, p := range points {
		if !p.Date.Before(start) {
			dateSet[p.Date] = struct{}{}
		}
	}
	dates := make([]time.Time, 0, len(dateSet))
	for d := range dateSet {
		dates = append(dates, d)
	}
	sort.Slice(dates, func(i, j int) bool { return dates[i].Before(dates[j]) })

	cursor := make(map[uuid.UUID]int, len(byAccount))
	carried := make(map[uuid.UUID]float64, len(byAccount))
	for accountID, series := range byAccount {
		if series[0].Stated {
			carried[accountID] = series[0].Balance
		}
	}
	out := make([]Point, 0, len(dates))
	for i, d := range dates {
		var net float64
		for accountID, series := range byAccount {
			before, had := carried[accountID]
			for cursor[accountID] < len(series) && !series[cursor[accountID]].Date.After(d) {
				carried[accountID] = series[cursor[accountID]].Balance
				cursor[accountID]++
			}
			if had && i > 0 {
				net += convert(accountID, carried[accountID]-before, d)
			}
		}
		var sum float64
		for accountID, v := range carried {
			sum += convert(accountID, v, d)
		}
		out = append(out, Point{Date: d, Balance: sum, Net: net})
	}
	return out
}

func uuidStrings(ids []uuid.UUID) []string {
	out := make([]string, len(ids))
	for i, id := range ids {
		out[i] = id.String()
	}
	return out
}
