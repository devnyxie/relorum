// Package balance owns "what is this user's balance": right now, over time,
// and how much of it is on hold. It's a leaf - plain functions over
// *sql.DB, depending on nothing else in this module - so server/goals
// (deposit guardrail) and server/expenses (summary) share one definition
// without importing each other.
//
// History is reconstructed from bank_transactions.balance_after_amount in
// ledger order (booking_date, then day_seq - see sequence.go). Current
// prefers that same reconstruction so the headline number and the chart's
// last point can never disagree; the bank's own reported balance
// (bank_account_balances) is a cross-check and the fallback for an account
// with no usable transactions.
package balance

import (
	"database/sql"
	"log"
	"math"
	"sort"
	"time"

	"github.com/google/uuid"
)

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

// Point is the user's summed balance at the end of a day.
type Point struct {
	Date    time.Time
	Balance float64
}

// Current returns the balance across every connected account: each
// account's balance after its last settled transaction, falling back to the
// bank's reported booked balance for an account with no such transaction.
func Current(db *sql.DB, userID uuid.UUID) (float64, error) {
	reconstructed, err := latestBalances(db, userID)
	if err != nil {
		return 0, err
	}
	reported, err := reportedBookedBalances(db, userID)
	if err != nil {
		return 0, err
	}

	var total float64
	for accountID, bal := range reconstructed {
		if rep, ok := reported[accountID]; ok && math.Abs(rep-bal) > 0.005 {
			log.Printf("balance: account %s reconstructs to %.2f but the bank reports %.2f booked", accountID, bal, rep)
		}
		total += bal
	}
	for accountID, rep := range reported {
		if _, ok := reconstructed[accountID]; !ok {
			total += rep
		}
	}
	return total, nil
}

// History returns one point per day on which any account's balance was
// recorded, oldest first, each the sum across accounts of their latest
// known balance at or before that day.
func History(db *sql.DB, userID uuid.UUID) ([]Point, error) {
	rows, err := db.Query(
		`SELECT DISTINCT ON (t.account_id, t.booking_date)
		        t.account_id, t.booking_date, t.balance_after_amount
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND (ba.currency IS NULL OR ba.currency = (SELECT currency FROM users WHERE id = $1)) AND t.balance_after_amount IS NOT NULL AND `+bookedSQL+`
		   AND t.booking_date IS NOT NULL
		 ORDER BY t.account_id, t.booking_date, `+ledgerInDayDesc,
		userID,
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
	return mergeAccountHistories(points), nil
}

// Pending is how much of the user's booked balance is currently on hold
// (card authorisations and the like): booked minus available, summed over
// accounts where the bank reports both and available is the lower one.
func Pending(db *sql.DB, userID uuid.UUID) (float64, error) {
	rows, err := db.Query(
		`SELECT b.account_id, b.balance_type, b.amount
		 FROM bank_account_balances b
		 JOIN bank_accounts ba ON ba.id = b.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND (ba.currency IS NULL OR ba.currency = (SELECT currency FROM users WHERE id = $1)) AND b.balance_type IN ('ITBD', 'ITAV', 'CLBD', 'CLAV')`,
		userID,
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
	for _, kinds := range byAccount {
		total += onHold(kinds)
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

func latestBalances(db *sql.DB, userID uuid.UUID) (map[uuid.UUID]float64, error) {
	rows, err := db.Query(
		`SELECT DISTINCT ON (t.account_id) t.account_id, t.balance_after_amount
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND (ba.currency IS NULL OR ba.currency = (SELECT currency FROM users WHERE id = $1)) AND t.balance_after_amount IS NOT NULL AND `+bookedSQL+`
		   AND t.booking_date IS NOT NULL
		 ORDER BY t.account_id, `+ledgerDesc,
		userID,
	)
	if err != nil {
		return nil, err
	}
	return scanAccountBalances(rows)
}

// reportedBookedBalances is the bank's own booked figure per account:
// closing booked where reported, else interim booked.
func reportedBookedBalances(db *sql.DB, userID uuid.UUID) (map[uuid.UUID]float64, error) {
	rows, err := db.Query(
		`SELECT b.account_id, b.balance_type, b.amount
		 FROM bank_account_balances b
		 JOIN bank_accounts ba ON ba.id = b.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND (ba.currency IS NULL OR ba.currency = (SELECT currency FROM users WHERE id = $1)) AND b.balance_type IN ('CLBD', 'ITBD')`,
		userID,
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
}

// mergeAccountHistories turns per-account end-of-day balances into one
// summed series. On a day when only some accounts moved, the others carry
// their last known balance forward; an account contributes nothing before
// its first recorded day.
func mergeAccountHistories(points []accountDay) []Point {
	dateSet := map[time.Time]struct{}{}
	byAccount := map[uuid.UUID][]accountDay{}
	for _, p := range points {
		dateSet[p.Date] = struct{}{}
		byAccount[p.AccountID] = append(byAccount[p.AccountID], p)
	}
	dates := make([]time.Time, 0, len(dateSet))
	for d := range dateSet {
		dates = append(dates, d)
	}
	sort.Slice(dates, func(i, j int) bool { return dates[i].Before(dates[j]) })
	for _, series := range byAccount {
		sort.Slice(series, func(i, j int) bool { return series[i].Date.Before(series[j].Date) })
	}

	cursor := make(map[uuid.UUID]int, len(byAccount))
	carried := make(map[uuid.UUID]float64, len(byAccount))
	out := make([]Point, 0, len(dates))
	for _, d := range dates {
		for accountID, series := range byAccount {
			for cursor[accountID] < len(series) && !series[cursor[accountID]].Date.After(d) {
				carried[accountID] = series[cursor[accountID]].Balance
				cursor[accountID]++
			}
		}
		var sum float64
		for _, v := range carried {
			sum += v
		}
		out = append(out, Point{Date: d, Balance: sum})
	}
	return out
}
