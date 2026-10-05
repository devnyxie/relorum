// Package aggregate resolves a tracked item's category/merchant/keyword
// binding (see server/db/migrations/00012_item_bindings.sql) to the set of
// matching bank_transactions and their stats - the live equivalent of what
// a single payment_series row already stores for a series-linked item, but
// computed on demand since nothing precomputes/caches stats for these
// coarser binding kinds. Used by server/items' EnrichItems to derive a
// binding-tracked item's price/cadence the same way a series-linked item's
// already are.
package aggregate

import (
	"database/sql"
	"fmt"

	"github.com/google/uuid"
)

// Querier is the minimal *sql.DB/*sql.Tx surface this package needs.
type Querier interface {
	Query(query string, args ...any) (*sql.Rows, error)
}

// Predicate identifies which bank_transactions match a binding. Exactly
// one of Category/MerchantID/KeywordPattern is meaningful, chosen by Kind -
// mirrors tracked_items' binding_kind/binding_category/binding_merchant_id/
// binding_keyword columns.
type Predicate struct {
	Kind           string // "category" | "merchant" | "keyword"
	Category       string
	MerchantID     uuid.UUID
	KeywordPattern string
}

// Transaction is one matched bank_transactions row, newest first.
// CounterpartyName/Description are included alongside the numbers needed
// for cadence derivation because the other real consumer of this package
// (a binding's live preview, before the user commits to creating it) needs
// something a human can recognize per match, not just a date and amount.
type Transaction struct {
	ID               uuid.UUID
	BookingDate      sql.NullTime
	Amount           float64
	CounterpartyName sql.NullString
	Description      sql.NullString
}

// Result is everything a caller needs to derive display/cadence stats for
// a binding - occurrence count and mean amount (the same two numbers a
// payment_series row stores for a single series), plus the matched
// transactions themselves for a gap-based cadence estimate.
type Result struct {
	OccurrenceCount int
	AmountMean      float64
	Transactions    []Transaction
}

// Aggregate finds every debit bank_transactions row matching p for userID.
// One shared join (bank_transactions -> bank_accounts -> bank_connections,
// scoped to userID), varying only the extra predicate by Kind - so a
// future binding kind is one more switch case here, not a new query
// shape.
func Aggregate(q Querier, userID uuid.UUID, p Predicate) (Result, error) {
	var extraClause string
	var extraArg any
	switch p.Kind {
	case "category":
		extraClause = "t.category = $2"
		extraArg = p.Category
	case "merchant":
		extraClause = "t.series_id IN (SELECT id FROM payment_series WHERE merchant_id = $2)"
		extraArg = p.MerchantID
	case "keyword":
		extraClause = "(t.description ILIKE $2 OR t.counterparty_name ILIKE $2)"
		extraArg = "%" + p.KeywordPattern + "%"
	default:
		return Result{}, fmt.Errorf("aggregate: unknown predicate kind %q", p.Kind)
	}

	rows, err := q.Query(
		fmt.Sprintf(`
			SELECT t.id, t.booking_date, t.amount, t.counterparty_name, t.description
			FROM bank_transactions t
			JOIN bank_accounts ba ON ba.id = t.account_id
			JOIN bank_connections bc ON bc.id = ba.connection_id
			WHERE bc.user_id = $1 AND (ba.currency IS NULL OR ba.currency = (SELECT currency FROM users WHERE id = $1)) AND t.credit_debit = 'DBIT' AND %s
			ORDER BY t.booking_date DESC NULLS LAST`, extraClause),
		userID, extraArg,
	)
	if err != nil {
		return Result{}, err
	}
	defer rows.Close()

	var res Result
	var sum float64
	for rows.Next() {
		var t Transaction
		if err := rows.Scan(&t.ID, &t.BookingDate, &t.Amount, &t.CounterpartyName, &t.Description); err != nil {
			return Result{}, err
		}
		res.Transactions = append(res.Transactions, t)
		sum += t.Amount
	}
	if err := rows.Err(); err != nil {
		return Result{}, err
	}
	res.OccurrenceCount = len(res.Transactions)
	if res.OccurrenceCount > 0 {
		res.AmountMean = sum / float64(res.OccurrenceCount)
	}
	return res, nil
}
