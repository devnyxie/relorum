package expenses

import (
	"database/sql"
	"log"

	"github.com/devnyxie/jinsei-loop/merchants"
	"github.com/google/uuid"
)

// RecategorizeAll re-applies categorization to every transaction already
// stored for a user, using only already-stored data - no Enable Banking
// calls, so it's free to run any time, including right after a
// merchants/seed.go deploy (SyncBank's upsert alone can't retroactively
// fix rows outside its fetch window). Doubles as the one-time backfill
// path for two things SyncBank now also does for transactions synced
// going forward: computing fingerprint/category_generic, and running
// payment_series clustering (see server/payments) - a transaction synced
// before this feature existed would otherwise never get either. Ordered
// by booking_date so historical rows feed the incremental clustering pass
// in the same chronological order a fresh sync would have produced.
//
// Returns the number of transactions whose category actually changed,
// not the number written - every non-manual row gets a fresh UPDATE
// every run (fingerprint/category_generic/payment_series backfill still
// needs to happen for all of them), but the vast majority already have
// the right category, so counting every write made "Re-categorized 294
// transactions" a meaningless number dominated by no-ops.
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
		// clean_merchant_name is written unconditionally here (even for a row
		// with clean_merchant_name_manual=true) - the DB-level
		// preserve_manual_transaction_overrides trigger (see
		// server/db/migrations/00005_bank_sync.sql) clamps it back to the
		// existing manual value, so every write site doesn't need its own
		// copy of that rule.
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
