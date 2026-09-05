// Package payments is the recurring-payment clustering engine
// (payment_series) plus its HTTP API. See docs/ideas/pattern-recognizer.md
// for the full design.
package payments

import (
	"database/sql"
	"math"
	"time"

	"github.com/devnyxie/jinsei-loop/merchants"
	"github.com/google/uuid"
)

// Service is the payment_series clustering + API layer. Depends only on
// server/merchants (for the Uncategorized/AllowedEditCategories category
// vocabulary) - never on server/fsq or server/bank, so items.go (which
// calls DetachSeriesFromItem/PaymentSeriesSuggestion/AmountVariesThreshold
// via the compatibility shim in server/app_compat.go) can reach this
// package without pulling in the whole Enable Banking client.
type Service struct {
	DB *sql.DB
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
}

// amountToleranceRatio is how far a transaction's amount may drift from a
// series' running mean and still count as "the same recurring payment" -
// this is what lets a legitimately variable-amount bill (the documented
// 3437/3454/3486 PLN rent case in payment-categorization-limits.md)
// cluster into one series instead of three independent non-qualifying
// singletons under exact-amount grouping. Starting value, not tuned
// against real usage yet - see "Open questions" in
// docs/ideas/pattern-recognizer.md.
const amountToleranceRatio = 0.15

// minRecurringIntervalDays is the floor a 2-occurrence series must clear
// (average gap between first and last hit) before it's confident enough
// to interrupt the user. Two payments to the same payee at the same
// price a few days apart look exactly like a fixed-price vending machine
// or kiosk (see the c+c DELIKOMAT case in pattern-recognizer.md, 11
// occurrences at 5.00 PLN averaging ~4.6 days apart) rather than a real
// recurring bill; a genuine monthly bill clears this floor by a wide
// margin on just its second occurrence.
const minRecurringIntervalDays = 20.0

// seriesConfidence combines the signals pattern-recognizer.md's design
// calls for into a single 0..1 score used only for ranking/display, never
// for gating - the promotion rule (promotionEligible) is what decides
// whether a series is shown at all. occurrenceCount saturates around 4+
// hits; avgIntervalDays only contributes once it clears the same floor
// promotion uses (a tight cadence is a negative signal, not a smaller
// positive one, so it's simply excluded rather than scored down);
// amountCV (coefficient of variation - stddev/mean) rewards a tight,
// stable amount; ibanAgrees is a small bonus for a corroborating
// creditor_iban match, never a substitute for the fingerprint match that
// got the transaction here in the first place.
func seriesConfidence(occurrenceCount int, avgIntervalDays float64, amountCV float64, ibanAgrees bool) float64 {
	occurrenceSignal := min(1, float64(occurrenceCount-1)/3.0)

	intervalSignal := 0.0
	if occurrenceCount >= 2 && avgIntervalDays >= minRecurringIntervalDays {
		intervalSignal = min(1, avgIntervalDays/30.0)
	}

	amountStability := 1 - min(1, amountCV)

	ibanBonus := 0.0
	if ibanAgrees {
		ibanBonus = 1
	}

	confidence := 0.5*occurrenceSignal + 0.3*intervalSignal + 0.1*amountStability + 0.1*ibanBonus
	return max(0, min(1, confidence))
}

// promotionEligible decides whether a series may leave 'pending' and
// become a real suggestion. Two independent gates, both required:
//   - categoryEligible: the series' payments still need a per-user
//     answer - either genuinely Uncategorized, or resolved only to a
//     known aggregator/opaque-rail placeholder (MerchantPattern.Generic,
//     e.g. "Autopay (BLIK)", "Google Play"). A series that already
//     resolves to a specific, correct merchant (Netflix, a real named
//     shop, ...) never promotes no matter how often it recurs - there's
//     nothing left to ask about. See "Eligibility guardrail" in
//     docs/ideas/pattern-recognizer.md.
//   - recurrence: 3+ occurrences on their own are enough (matches the
//     bar the old getBankCounterparties picker used); at exactly 2,
//     the interval floor above has to substitute for the confidence a
//     third hit would otherwise supply - this is the direct fix for "two
//     repeating payments to the same destination should count as a
//     pattern" without also admitting every fixed-price vending-machine
//     habit on its second hit.
func promotionEligible(occurrenceCount int, avgIntervalDaysValid bool, avgIntervalDays float64, categoryEligible bool) bool {
	if !categoryEligible {
		return false
	}
	if occurrenceCount >= 3 {
		return true
	}
	if occurrenceCount == 2 {
		return avgIntervalDaysValid && avgIntervalDays >= minRecurringIntervalDays
	}
	return false
}

// AttachTransactionToSeries is the sync-time clustering step: given a
// transaction's already-computed fingerprint/category signals, find an
// existing payment_series it belongs to (same user+fingerprint+currency+
// direction, amount within amountToleranceRatio of the series' running
// mean) or start a new one, then point bank_transactions.series_id at
// it. Called once per transaction, right after it's first assigned a
// series_id - never re-run against a transaction that already has one,
// so a resync can't double-count it into the running stats. See
// docs/ideas/pattern-recognizer.md for the full design; this is the
// "Clustering" section translated to Go, with the confidence formula's
// gap-variance ("regularity_signal") simplified for this first pass to
// avg gap over the series' full span (last_seen-first_seen)/(n-1) rather
// than true per-gap stddev, which would need per-occurrence dates stored
// separately - revisit if that coarser proxy proves insufficient once
// there's real usage to check it against.
func (s *Service) AttachTransactionToSeries(txID, userID uuid.UUID, fp, currency, direction string, amount float64, bookingDate time.Time, creditorIBAN *string, categoryEligible bool) error {
	if fp == "" {
		// No usable identity signal (blank counterparty and description) -
		// nothing to cluster this transaction against.
		return nil
	}

	type candidate struct {
		id              uuid.UUID
		occurrenceCount int
		amountMean      float64
		amountStddev    float64
		firstSeen       time.Time
		lastSeen        time.Time
		status          string
		repIBAN         sql.NullString
		category        sql.NullString
		cleanName       sql.NullString
	}

	rows, err := s.DB.Query(
		`SELECT id, occurrence_count, amount_mean, amount_stddev, first_seen, last_seen, status, representative_creditor_iban, category, clean_name
		 FROM payment_series
		 WHERE user_id = $1 AND fingerprint = $2 AND currency = $3 AND direction = $4`,
		userID, fp, currency, direction,
	)
	if err != nil {
		return err
	}
	var candidates []candidate
	for rows.Next() {
		var c candidate
		if err := rows.Scan(&c.id, &c.occurrenceCount, &c.amountMean, &c.amountStddev, &c.firstSeen, &c.lastSeen, &c.status, &c.repIBAN, &c.category, &c.cleanName); err != nil {
			rows.Close()
			return err
		}
		candidates = append(candidates, c)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	rows.Close()

	var match *candidate
	for i := range candidates {
		c := &candidates[i]
		if c.amountMean != 0 && math.Abs(amount-c.amountMean)/c.amountMean <= amountToleranceRatio {
			match = c
			break
		}
	}

	var repIBANParam sql.NullString
	if creditorIBAN != nil {
		repIBANParam = sql.NullString{String: *creditorIBAN, Valid: true}
	}

	if match == nil {
		seriesID, err := uuid.NewRandom()
		if err != nil {
			return err
		}
		confidence := seriesConfidence(1, 0, 0, false)
		if _, err := s.DB.Exec(
			`INSERT INTO payment_series
			 (id, user_id, fingerprint, direction, currency, amount_mean, amount_stddev,
			  occurrence_count, first_seen, last_seen, confidence, status, representative_creditor_iban)
			 VALUES ($1,$2,$3,$4,$5,$6,0,1,$7,$7,$8,'pending',$9)`,
			seriesID, userID, fp, direction, currency, amount, bookingDate, confidence, repIBANParam,
		); err != nil {
			return err
		}
		_, err = s.DB.Exec(`UPDATE bank_transactions SET series_id=$1 WHERE id=$2`, seriesID, txID)
		return err
	}

	// Welford's online algorithm for amount_mean/amount_stddev - avoids
	// re-scanning every prior member transaction on each new one. M2 (the
	// running sum of squared deviations Welford's algorithm actually
	// needs) isn't persisted separately; it's cheap to recover from the
	// stored population stddev (stddev^2 * n) and the tiny floating-point
	// drift that introduces doesn't matter at this scale.
	n := match.occurrenceCount
	newN := n + 1
	delta := amount - match.amountMean
	newMean := match.amountMean + delta/float64(newN)
	m2 := match.amountStddev * match.amountStddev * float64(n)
	newM2 := m2 + delta*(amount-newMean)
	newStddev := math.Sqrt(newM2 / float64(newN))

	newFirstSeen, newLastSeen := match.firstSeen, match.lastSeen
	if bookingDate.Before(newFirstSeen) {
		newFirstSeen = bookingDate
	}
	if bookingDate.After(newLastSeen) {
		newLastSeen = bookingDate
	}

	var avgIntervalDays sql.NullFloat64
	if newN >= 2 {
		spanDays := newLastSeen.Sub(newFirstSeen).Hours() / 24
		avgIntervalDays = sql.NullFloat64{Float64: spanDays / float64(newN-1), Valid: true}
	}

	ibanAgrees := match.repIBAN.Valid && creditorIBAN != nil && match.repIBAN.String == *creditorIBAN
	amountCV := 0.0
	if newMean != 0 {
		amountCV = newStddev / newMean
	}
	confidence := seriesConfidence(newN, avgIntervalDays.Float64, amountCV, ibanAgrees)

	status := match.status
	if status == "pending" && promotionEligible(newN, avgIntervalDays.Valid, avgIntervalDays.Float64, categoryEligible) {
		status = "suggested"
	}

	if _, err := s.DB.Exec(
		`UPDATE payment_series SET
		   amount_mean=$1, amount_stddev=$2, occurrence_count=$3,
		   first_seen=$4, last_seen=$5, avg_interval_days=$6, confidence=$7,
		   status=$8, representative_creditor_iban=COALESCE(representative_creditor_iban, $9),
		   updated_at=now()
		 WHERE id=$10`,
		newMean, newStddev, newN, newFirstSeen, newLastSeen, avgIntervalDays, confidence,
		status, repIBANParam, match.id,
	); err != nil {
		return err
	}

	// A series the user already resolved (POST /payment-series/:id/categorize
	// - api.go) carries its own category/clean_name; propagate it onto this
	// newly-attached transaction too, with the same *_manual flags syncBank's
	// own per-transaction override uses, so it stays put through a later
	// resync/recategorize rather than reverting to the generic seed-pattern
	// label. This is what makes "future syncs land pre-categorized"
	// (docs/ideas/pattern-recognizer.md) actually true, rather than only
	// fixing the transactions that existed at the moment the user resolved
	// the series.
	if match.category.Valid {
		_, err = s.DB.Exec(
			`UPDATE bank_transactions SET series_id=$1, category=$2, category_manual=true,
			 clean_merchant_name=COALESCE($3, clean_merchant_name), clean_merchant_name_manual=true
			 WHERE id=$4`,
			match.id, match.category.String, match.cleanName, txID,
		)
		return err
	}

	_, err = s.DB.Exec(`UPDATE bank_transactions SET series_id=$1 WHERE id=$2`, match.id, txID)
	return err
}

// DetachSeriesFromItem is called once the item's own series_id has already
// been cleared/deleted (deleteItem/unlinkItemSeries in server/items.go) and
// recomputes the series' status from scratch, rather than
// setting a hardcoded value - a status of 'dismissed' here would remove the
// series from GET /items/linkable-payments entirely (it filters out
// dismissed), permanently blocking the user from ever re-linking the exact
// same real recurring payment after an accidental delete or a deliberate
// unlink. The recomputation mirrors AttachTransactionToSeries's own
// promotion logic:
//   - if the series already has its own `category` (independently resolved
//     via POST .../categorize, unrelated to being tracked as an item),
//     that resolution is kept - status goes back to 'categorized', not
//     lost just because the item link is gone.
//   - otherwise, re-run the same occurrence/interval/categoryEligible
//     check a fresh transaction attach would use, against the series' own
//     current stats and one representative member transaction's
//     category/category_generic - 'suggested' if it still clears that
//     bar, 'pending' if it only ever qualified for linking via the
//     consumable-picker's looser rule (see passesLinkQualityBar in
//     detail-panel.tsx). Either way it stays visible in the linkable
//     picker; only 'suggested' also re-enters the proactive feed.
func (s *Service) DetachSeriesFromItem(seriesID uuid.UUID) error {
	var category sql.NullString
	var occurrenceCount int
	var avgIntervalDays sql.NullFloat64
	if err := s.DB.QueryRow(
		`SELECT category, occurrence_count, avg_interval_days FROM payment_series WHERE id=$1`,
		seriesID,
	).Scan(&category, &occurrenceCount, &avgIntervalDays); err != nil {
		return err
	}

	newStatus := "pending"
	clearName := true
	if category.Valid {
		newStatus = "categorized"
		clearName = false
	} else {
		var repCategory string
		var repGeneric bool
		// Best-effort: if this scan fails (e.g. every member transaction
		// somehow vanished), categoryEligible just defaults false and this
		// falls back to 'pending' - never an error worth failing the
		// detach over.
		_ = s.DB.QueryRow(
			`SELECT category, category_generic FROM bank_transactions
			 WHERE series_id = $1 ORDER BY booking_date DESC NULLS LAST LIMIT 1`,
			seriesID,
		).Scan(&repCategory, &repGeneric)
		categoryEligible := repCategory == merchants.Uncategorized || repGeneric
		if promotionEligible(occurrenceCount, avgIntervalDays.Valid, avgIntervalDays.Float64, categoryEligible) {
			newStatus = "suggested"
		}
	}

	_, err := s.DB.Exec(
		`UPDATE payment_series SET status=$1,
		 clean_name = CASE WHEN $2 THEN NULL ELSE clean_name END,
		 updated_at=now() WHERE id=$3`,
		newStatus, clearName, seriesID,
	)
	return err
}
