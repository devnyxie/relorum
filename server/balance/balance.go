// Package balance is a single-query leaf: "what's this user's current
// balance across every connected bank account." Extracted out of
// server/expenses so server/goals can call the same query too (its
// deposit guardrail needs to compare a would-be reserve against the real
// balance) without either importing the other - both are siblings of this
// package instead.
package balance

import (
	"database/sql"

	"github.com/google/uuid"
)

// Current approximates a user's balance from each account's most recent
// synced balance_after_amount (no live-balance API call, only
// transactions are pulled), summed across every connected account.
func Current(db *sql.DB, userID uuid.UUID) (float64, error) {
	var total sql.NullFloat64
	err := db.QueryRow(
		`SELECT SUM(latest.balance_after_amount)
		 FROM (
		   SELECT DISTINCT ON (t.account_id) t.balance_after_amount
		   FROM bank_transactions t
		   JOIN bank_accounts ba ON ba.id = t.account_id
		   JOIN bank_connections bc ON bc.id = ba.connection_id
		   WHERE bc.user_id = $1 AND t.balance_after_amount IS NOT NULL
		   ORDER BY t.account_id, t.booking_date DESC NULLS LAST, t.created_at DESC
		 ) latest`,
		userID,
	).Scan(&total)
	return total.Float64, err
}
