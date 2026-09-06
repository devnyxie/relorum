package expenses

import (
	"database/sql"
	"log"

	"github.com/devnyxie/jinsei-loop/merchants"
	"github.com/google/uuid"
)

// RecategorizeAll re-applies categorization to every transaction already
// stored for a user, using only already-stored data (no Enable Banking
// calls), so it's free to run any time - e.g. after a merchants/seed.go
// deploy. Also backfills fingerprint/category_generic and payment_series
// clustering for transactions synced before those existed. Ordered by
// booking_date so historical rows feed clustering in the same order a
// fresh sync would.
//
// Returns the number of transactions whose category actually changed,
// not the number written - every row gets a fresh UPDATE, but most
// already have the right category, so counting writes would be a
// meaningless number dominated by no-ops.
func (s *Service) RecategorizeAll(userID uuid.UUID) (int, error) {
	patterns := merchants.LoadMerchantPatterns()

	rows, err := s.DB.Query(
		`SELECT t.id, t.category, COALESCE(t.counterparty_name, ''), COALESCE(t.description, ''), t.credit_debit,
		        t.booking_date, t.amount, t.currency, t.creditor_iban, t.series_id
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND t.category_manual = false
		 ORDER BY t.booking_date ASC NULLS LAST`,
		userID,
	)
	if err != nil {
		return 0, err
	}
	type row struct {
		id           uuid.UUID
		oldCategory  string
		counterparty string
		desc         string
		cd           string
		bookingDate  sql.NullTime
		amount       float64
		currency     string
		creditorIBAN sql.NullString
		seriesID     uuid.NullUUID
	}
	var toUpdate []row
	for rows.Next() {
		var r row
		if err := rows.Scan(&r.id, &r.oldCategory, &r.counterparty, &r.desc, &r.cd, &r.bookingDate, &r.amount, &r.currency, &r.creditorIBAN, &r.seriesID); err != nil {
			continue
		}
		toUpdate = append(toUpdate, r)
	}
	rows.Close()

	changedCount := 0
	for _, r := range toUpdate {
		category, cleanName, generic := s.FSQ.CategorizeWithFallback(patterns, r.counterparty, r.desc, r.cd)
		fp := merchants.Fingerprint(r.counterparty, r.desc)
		// clean_merchant_name is written unconditionally, even for a
		// manually-named row - a DB trigger clamps it back to the manual
		// value, so this doesn't need its own copy of that rule.
		_, err := s.DB.Exec(
			`UPDATE bank_transactions SET category=$1, category_generic=$2, fingerprint=$3, clean_merchant_name=$4
			 WHERE id=$5`,
			category, generic, fp, cleanName, r.id,
		)
		if err == nil && !r.seriesID.Valid && r.bookingDate.Valid {
			var creditorIBAN *string
			if r.creditorIBAN.Valid {
				creditorIBAN = &r.creditorIBAN.String
			}
			categoryEligible := category == merchants.Uncategorized || generic
			if attachErr := s.Payments.AttachTransactionToSeries(r.id, userID, fp, r.currency, r.cd, r.amount, r.bookingDate.Time, creditorIBAN, categoryEligible); attachErr != nil {
				log.Println("Error attaching transaction to payment series during recategorize:", attachErr)
			}
		}
		if err != nil {
			continue
		}
		if category != r.oldCategory {
			changedCount++
		}
	}
	return changedCount, nil
}
