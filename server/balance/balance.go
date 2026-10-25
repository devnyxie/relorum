// Package balance owns "what is this user's balance": right now, over time,
// how much of it is on hold, and how much goals set aside. It's a leaf - plain functions over
// *sql.DB, depending on nothing else in this module - so server/goals
// (deposit guardrail) and server/expenses (summary) share one definition
// without importing each other.
//
// History is reconstructed from bank_transactions.balance_after_amount in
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
	"database/sql"
	"log"
	"math"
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

// bookedSQL is IsBooked as a predicate on a bank_transactions alias `t`.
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
		 FROM bank_transactions t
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

// SetAsideByAccount is what open goals hold on each of the scope's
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

// SetAside is what open goals hold across the scope's accounts, worth today.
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
		 FROM bank_transactions t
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

// statedBalances is each manual account's latest stated balance.
func statedBalances(db *sql.DB, s scope.Scope) ([]accountDay, error) {
	return queryStated(db, s, `SELECT DISTINCT ON (account_id) account_id, recorded_on, amount
		 FROM account_balance_entries WHERE account_id = ANY($1::uuid[])
		 ORDER BY account_id, recorded_on DESC`)
}

// statedHistory is every balance the user stated for a manual account.
func statedHistory(db *sql.DB, s scope.Scope) ([]accountDay, error) {
	return queryStated(db, s, `SELECT account_id, recorded_on, amount
		 FROM account_balance_entries WHERE account_id = ANY($1::uuid[])`)
}

func queryStated(db *sql.DB, s scope.Scope, query string) ([]accountDay, error) {
	var manual []uuid.UUID
	for _, a := range s.Accounts {
		if a.Manual {
			manual = append(manual, a.ID)
		}
	}
	if len(manual) == 0 {
		return nil, nil
	}
	rows, err := db.Query(query, uuidStrings(manual))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []accountDay
	for rows.Next() {
		p := accountDay{Stated: true}
		if err := rows.Scan(&p.AccountID, &p.Date, &p.Balance); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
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
