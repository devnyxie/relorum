package balance

import (
	"database/sql"
	"fmt"
	"log"
	"sort"
	"time"

	"github.com/google/uuid"
)

// LedgerRow is one transaction as the sequencer sees it. Amounts are integer
// cents so the chain comparison below is exact.
type LedgerRow struct {
	ID          uuid.UUID
	SignedCents int64 // + for a credit, - for a debit
	HasBalance  bool
	AfterCents  int64 // balance_after_amount; meaningful only if HasBalance
}

func (r LedgerRow) beforeCents() int64 { return r.AfterCents - r.SignedCents }

// OrderDay puts one account's transactions from a single booking_date into
// the order the bank processed them, using only the balance chain: row B
// follows row A exactly when B's balance-before equals A's balance-after.
// certain is false when the chain doesn't resolve to one unambiguous order
// (a row without a balance, a gap, two rows that could both come next); the
// returned order is then a deterministic fallback - by id - not a claim
// about chronology, and callers must not present it as one.
func OrderDay(rows []LedgerRow) (ordered []LedgerRow, certain bool) {
	ordered = append([]LedgerRow(nil), rows...)
	if len(ordered) <= 1 {
		return ordered, true
	}

	fallback := func() ([]LedgerRow, bool) {
		out := append([]LedgerRow(nil), rows...)
		sort.Slice(out, func(i, j int) bool { return out[i].ID.String() < out[j].ID.String() })
		return out, false
	}

	afterOwners := make(map[int64]int, len(rows))
	byBefore := make(map[int64][]int, len(rows))
	for i, r := range rows {
		if !r.HasBalance {
			return fallback()
		}
		afterOwners[r.AfterCents]++
		byBefore[r.beforeCents()] = append(byBefore[r.beforeCents()], i)
	}

	// The first row of the day is the only one whose starting balance isn't
	// some other row's closing balance.
	start := -1
	for i, r := range rows {
		if afterOwners[r.beforeCents()] == 0 {
			if start != -1 {
				return fallback()
			}
			start = i
		}
	}
	if start == -1 {
		return fallback()
	}

	visited := make([]bool, len(rows))
	chain := make([]LedgerRow, 0, len(rows))
	cur := start
	for {
		visited[cur] = true
		chain = append(chain, rows[cur])
		if len(chain) == len(rows) {
			return chain, true
		}
		next := -1
		for _, i := range byBefore[rows[cur].AfterCents] {
			if visited[i] {
				continue
			}
			if next != -1 {
				return fallback()
			}
			next = i
		}
		if next == -1 {
			return fallback()
		}
		cur = next
	}
}

// Resequence recomputes day_seq for the given account's booking dates. Safe
// to re-run: it rewrites the same values for unchanged data.
func Resequence(db *sql.DB, accountID uuid.UUID, dates []time.Time) error {
	if len(dates) == 0 {
		return nil
	}
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	for _, date := range dates {
		rows, err := loadDay(tx, accountID, date)
		if err != nil {
			return err
		}
		ordered, certain := OrderDay(rows)
		if !certain {
			log.Printf("balance: account %s on %s: balance chain is ambiguous, %d rows ordered by fallback",
				accountID, date.Format("2006-01-02"), len(rows))
		}
		for i, r := range ordered {
			if _, err := tx.Exec(`UPDATE transactions SET day_seq = $1 WHERE id = $2`, i+1, r.ID); err != nil {
				return fmt.Errorf("writing day_seq: %w", err)
			}
		}
	}
	return tx.Commit()
}

// ResequenceUnsequenced heals every account-day that still has a row with no
// day_seq: rows that predate the column, or a sync that failed part-way.
// Only NULL rows trigger work, so it's cheap to call at every startup.
func ResequenceUnsequenced(db *sql.DB) error {
	rows, err := db.Query(
		`SELECT DISTINCT account_id, booking_date
		 FROM transactions
		 WHERE day_seq IS NULL AND booking_date IS NOT NULL AND account_kind = 'bank'
		 ORDER BY account_id, booking_date`,
	)
	if err != nil {
		return err
	}
	pending := map[uuid.UUID][]time.Time{}
	var accounts []uuid.UUID
	for rows.Next() {
		var accountID uuid.UUID
		var date time.Time
		if err := rows.Scan(&accountID, &date); err != nil {
			rows.Close()
			return err
		}
		if _, seen := pending[accountID]; !seen {
			accounts = append(accounts, accountID)
		}
		pending[accountID] = append(pending[accountID], date)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}

	for _, accountID := range accounts {
		if err := Resequence(db, accountID, pending[accountID]); err != nil {
			return fmt.Errorf("resequencing account %s: %w", accountID, err)
		}
	}
	return nil
}

type queryer interface {
	Query(query string, args ...any) (*sql.Rows, error)
}

func loadDay(q queryer, accountID uuid.UUID, date time.Time) ([]LedgerRow, error) {
	rows, err := q.Query(
		`SELECT id,
		        ROUND((CASE credit_debit WHEN 'CRDT' THEN amount ELSE -amount END) * 100)::bigint,
		        balance_after_amount IS NOT NULL,
		        COALESCE(ROUND(balance_after_amount * 100)::bigint, 0)
		 FROM transactions
		 WHERE account_id = $1 AND booking_date = $2::date AND account_kind = 'bank'`,
		accountID, date.Format("2006-01-02"),
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []LedgerRow
	for rows.Next() {
		var r LedgerRow
		if err := rows.Scan(&r.ID, &r.SignedCents, &r.HasBalance, &r.AfterCents); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}
