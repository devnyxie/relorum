package main

import (
	"database/sql"
	"strings"

	"github.com/google/uuid"
)

// MerchantPattern is one row of the merchant_categories lookup table -
// in-house categorization instead of a third-party enrichment vendor (see
// server/db/migrations/00007_merchant_categorization.sql for why).
type MerchantPattern struct {
	Pattern     string
	Category    string
	CleanName   sql.NullString
	Priority    int
	CreditDebit sql.NullString
}

// loadMerchantPatterns loads the whole table - tens of rows, not thousands,
// so matching in Go against an in-memory slice is simpler and faster than
// a per-transaction SQL ILIKE. Ordered so the first match wins: an explicit
// priority can override, and otherwise the longest (most specific) pattern
// wins over a shorter, more generic one.
func loadMerchantPatterns(db *sql.DB) ([]MerchantPattern, error) {
	rows, err := db.Query(
		`SELECT pattern, category, clean_name, priority, credit_debit
		 FROM merchant_categories
		 ORDER BY priority DESC, length(pattern) DESC`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var patterns []MerchantPattern
	for rows.Next() {
		var p MerchantPattern
		if err := rows.Scan(&p.Pattern, &p.Category, &p.CleanName, &p.Priority, &p.CreditDebit); err != nil {
			continue
		}
		patterns = append(patterns, p)
	}
	return patterns, nil
}

const uncategorized = "Uncategorized"

// categorize matches counterparty+description (uppercased, concatenated -
// some patterns only ever appear in one field or the other) against the
// loaded patterns. Falls back to "Uncategorized" rather than leaving the
// field blank, so coverage gaps are visible instead of hidden.
func categorize(patterns []MerchantPattern, counterparty, description, creditDebit string) (category string, cleanName *string) {
	haystack := strings.ToUpper(counterparty + " " + description)
	for _, p := range patterns {
		if p.CreditDebit.Valid && p.CreditDebit.String != creditDebit {
			continue
		}
		if strings.Contains(haystack, p.Pattern) {
			if p.CleanName.Valid {
				name := p.CleanName.String
				return p.Category, &name
			}
			return p.Category, nil
		}
	}
	return uncategorized, nil
}

// recategorizeAll re-applies categorization to every transaction already
// stored for a user, using only already-stored data - no Enable Banking
// calls, so it's free to run any time, including right after adding new
// merchant_categories patterns (syncBank's upsert alone can't retroactively
// fix rows outside its fetch window).
func (a *App) recategorizeAll(userID uuid.UUID) (int, error) {
	patterns, err := loadMerchantPatterns(a.DB)
	if err != nil {
		return 0, err
	}

	rows, err := a.DB.Query(
		`SELECT t.id, COALESCE(t.counterparty_name, ''), COALESCE(t.description, ''), t.credit_debit
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1`,
		userID,
	)
	if err != nil {
		return 0, err
	}
	type row struct {
		id                     uuid.UUID
		counterparty, desc, cd string
	}
	var toUpdate []row
	for rows.Next() {
		var r row
		if err := rows.Scan(&r.id, &r.counterparty, &r.desc, &r.cd); err != nil {
			continue
		}
		toUpdate = append(toUpdate, r)
	}
	rows.Close()

	count := 0
	for _, r := range toUpdate {
		category, cleanName := categorize(patterns, r.counterparty, r.desc, r.cd)
		_, err := a.DB.Exec(
			"UPDATE bank_transactions SET category=$1, clean_merchant_name=$2 WHERE id=$3",
			category, cleanName, r.id,
		)
		if err != nil {
			continue
		}
		count++
	}
	return count, nil
}
