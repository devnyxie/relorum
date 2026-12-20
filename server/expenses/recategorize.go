package expenses

import (
	"database/sql"
	"log"

	"github.com/devnyxie/relorum/items"
	"github.com/devnyxie/relorum/labels"
	"github.com/devnyxie/relorum/merchants"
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
// meaningless number dominated by no-ops. onProgress is called after each
// transaction; the series/rules pass after the last one isn't counted.
func (s *Service) RecategorizeAll(userID uuid.UUID, onProgress func(processed, total int)) (int, error) {
	patterns := merchants.LoadMerchantPatterns()

	var country string
	if err := s.DB.QueryRow(`SELECT country FROM users WHERE id=$1`, userID).Scan(&country); err != nil {
		return 0, err
	}

	rows, err := s.DB.Query(
		`SELECT t.id, t.category, t.category_source = 'auto', COALESCE(t.counterparty_name, ''), COALESCE(t.description, ''), t.credit_debit,
		        t.booking_date, t.amount, t.currency, t.creditor_iban, t.series_id
		 FROM transactions t
		 JOIN accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1
		 ORDER BY t.booking_date ASC NULLS LAST`,
		userID,
	)
	if err != nil {
		return 0, err
	}
	type row struct {
		id           uuid.UUID
		oldCategory  sql.NullString
		autoCategory bool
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
		if err := rows.Scan(&r.id, &r.oldCategory, &r.autoCategory, &r.counterparty, &r.desc, &r.cd, &r.bookingDate, &r.amount, &r.currency, &r.creditorIBAN, &r.seriesID); err != nil {
			continue
		}
		toUpdate = append(toUpdate, r)
	}
	rows.Close()

	changedCount := 0
	onProgress(0, len(toUpdate))
	for i, r := range toUpdate {
		category, cleanName, generic, fsqPlaceID := s.FSQ.CategorizeWithFallback(patterns, r.counterparty, r.desc, r.cd, country)
		fp := merchants.Fingerprint(patterns, r.counterparty, r.desc, r.cd)

		var merchantID uuid.NullUUID
		if fsqPlaceID != nil {
			id, merchErr := s.Payments.GetOrCreateMerchantByFSQPlace(*fsqPlaceID, *cleanName, category)
			if merchErr != nil {
				log.Println("Error resolving FSQ-sourced merchant during recategorize:", merchErr)
			} else {
				merchantID = uuid.NullUUID{UUID: id, Valid: true}
			}
		}

		_, err := s.DB.Exec(
			`UPDATE transactions SET auto_category=$1, auto_title=$4, fingerprint=$3, merchant_id=$5,
			   category = CASE WHEN category_source = 'auto' THEN $1 ELSE category END,
			   category_generic = CASE WHEN category_source = 'auto' THEN $2 ELSE category_generic END,
			   clean_merchant_name = CASE WHEN title_source = 'auto' THEN $4 ELSE clean_merchant_name END
			 WHERE id=$6`,
			category, generic, fp, cleanName, merchantID, r.id,
		)
		if err == nil && !r.seriesID.Valid && r.bookingDate.Valid {
			var creditorIBAN *string
			if r.creditorIBAN.Valid {
				creditorIBAN = &r.creditorIBAN.String
			}
			if attachErr := s.Payments.AttachTransactionToSeries(r.id, userID, fp, r.currency, r.cd, r.amount, r.bookingDate.Time, creditorIBAN, merchantID); attachErr != nil {
				log.Println("Error attaching transaction to payment series during recategorize:", attachErr)
			}
		}
		onProgress(i+1, len(toUpdate))
		if err != nil {
			continue
		}
		if r.autoCategory && category != r.oldCategory.String {
			changedCount++
		}
	}

	// Every transaction's fingerprint is now current - merge any
	// payment_series that a fingerprinting-logic change split apart (or
	// re-key one that no longer matches its own stale fingerprint), and
	// recheck status for anything still pending. See ReconcileSeries.
	if err := s.Payments.ReconcileSeries(userID); err != nil {
		log.Println("Error reconciling payment series during recategorize:", err)
	}
	if err := items.ApplyRules(s.DB, userID); err != nil {
		log.Println("Error giving charges to items during recategorize:", err)
	}
	if err := labels.Apply(s.DB, userID); err != nil {
		log.Println("Error labelling transactions during recategorize:", err)
	}

	return changedCount, nil
}
