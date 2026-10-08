// Package payments is the recurring-payment clustering engine
// (payment_series) plus its HTTP API. See docs/ideas/pattern-recognizer.md
// for the full design.
package payments

import (
	"database/sql"
	"errors"
	"fmt"
	"math"
	"time"

	"github.com/devnyxie/relorum/merchants"
	"github.com/google/uuid"
)

// errTransactionGone means txID's bank_transactions row was deleted (e.g. by
// a concurrent DisconnectBank cascade, see server/bank/bank.go) between
// AttachTransactionToSeries reading it and writing series_id onto it. The
// caller logs and moves on (see server/bank/bank.go's call site) - returning
// here instead of committing is what stops a payment_series row from being
// created/updated for a transaction that no longer exists, which would
// otherwise orphan it permanently (nothing else ever revisits it).
var errTransactionGone = errors.New("payments: transaction no longer exists")

// Service is the payment_series clustering + API layer. Depends only on
// server/merchants (for the category vocabulary) - never on server/fsq or
// server/bank, so items.go (which reaches this package via the
// server/app_compat.go shim) doesn't pull in the whole Enable Banking client.
type Service struct {
	DB *sql.DB

	// merchantByPattern caches pattern -> merchants.id, written once by
	// SyncMerchantCatalog at boot and read-only afterward - no mutex
	// needed, since nothing mutates it after init() returns and the HTTP
	// server starts accepting requests. See catalog.go.
	merchantByPattern map[string]uuid.UUID
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
}

// amountToleranceRatio is how far a transaction's amount may drift from a
// series' running mean and still count as the same recurring payment -
// lets a legitimately variable-amount bill (e.g. rent that ticks up over
// time) cluster into one series instead of independent singletons. Not
// tuned against real usage yet.
const amountToleranceRatio = 0.15

// minRecurringIntervalDays is the floor a 2-occurrence series must clear
// (avg gap between first/last hit) before it's confident enough to
// interrupt the user - otherwise a fixed-price vending machine hit twice
// in a week looks identical to a real recurring bill.
const minRecurringIntervalDays = 20.0

// seriesConfidence combines occurrence count, interval, amount stability,
// and a corroborating IBAN into a single 0..1 display score - used only
// for ranking, never for gating (see promotionEligible for that).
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
// become a real suggestion. Two gates, both required: categoryEligible
// (the series is genuinely Uncategorized, or only resolved to a known
// aggregator/opaque-rail placeholder - a series already resolved to a
// specific correct merchant never promotes, there's nothing left to ask),
// and recurrence (3+ occurrences on their own are enough; at exactly 2,
// the interval floor has to substitute for the confidence a third hit
// would supply).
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
// transaction's fingerprint/category, find an existing payment_series it
// belongs to (same user+fingerprint+currency+direction, amount within
// amountToleranceRatio of the running mean) or start a new one. Called
// once per transaction, right after it's first assigned a series_id.
//
// Transactional and self-idempotent (does not rely solely on a caller's
// "never re-run against an already-attached transaction" contract - real
// drift was found in production data from exactly that assumption not
// holding, e.g. across a disconnect/reconnect cycle). A pg_advisory_xact_lock
// scoped to (user, fingerprint, currency, direction) - the same identity
// grouping ReconcileSeries treats as one cluster, see reconcile.go's
// reconcileGroupKey - serializes every concurrent call for that group, so
// two racing calls can't both read the same stale occurrence_count and
// both write n+1, and can't both decide "no candidate" and insert duplicate
// new series. The lock is released automatically on commit/rollback. A
// second check makes re-attaching the same txID a no-op regardless of
// locking, since idempotency-per-transaction and serialization-per-group
// are different guarantees.
func (s *Service) AttachTransactionToSeries(txID, userID uuid.UUID, fp, currency, direction string, amount float64, bookingDate time.Time, creditorIBAN *string, categoryEligible bool, resolvedMerchantID uuid.NullUUID) error {
	if fp == "" {
		return nil
	}

	tx, err := s.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	// Shared: attaches run side by side, but never during a reconcile.
	if _, err := tx.Exec(`SELECT pg_advisory_xact_lock_shared(hashtextextended($1, 0))`, userSeriesLockKey(userID)); err != nil {
		return err
	}
	lockKey := fmt.Sprintf("%s:%s:%s:%s", userID, fp, currency, direction)
	if _, err := tx.Exec(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, lockKey); err != nil {
		return err
	}

	var alreadyAttached bool
	if err := tx.QueryRow(`SELECT series_id IS NOT NULL FROM bank_transactions WHERE id=$1`, txID).Scan(&alreadyAttached); err != nil {
		return err
	}
	if alreadyAttached {
		return tx.Commit()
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

	rows, err := tx.Query(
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
		// merchantID is resolved once, at series creation. A seed-pattern
		// merchant is looked up straight from fp (a real-merchant-pattern
		// fingerprint IS the pattern string - patterns.go's Fingerprint
		// doc); resolvedMerchantID is the caller-supplied fallback for a
		// merchant discovered only through the FSQ Places fallback (which
		// has no pattern, so no fp-keyed lookup can find it - see
		// fsq.Service.CategorizeWithFallback/GetOrCreateMerchantByFSQPlace).
		// Never re-resolved after creation - a series' merchant_id is fixed
		// for its lifetime, same as its fingerprint (see the UPDATE branch
		// below, which leaves it untouched).
		merchantUUID, merchantOK := s.merchantByPattern[fp]
		merchantID := uuid.NullUUID{UUID: merchantUUID, Valid: merchantOK}
		if !merchantOK && resolvedMerchantID.Valid {
			merchantID = resolvedMerchantID
		}
		if _, err := tx.Exec(
			`INSERT INTO payment_series
			 (id, user_id, fingerprint, direction, currency, amount_mean, amount_stddev,
			  occurrence_count, first_seen, last_seen, confidence, status, representative_creditor_iban, merchant_id)
			 VALUES ($1,$2,$3,$4,$5,$6,0,1,$7,$7,$8,'pending',$9,$10)`,
			seriesID, userID, fp, direction, currency, amount, bookingDate, confidence, repIBANParam, merchantID,
		); err != nil {
			return err
		}
		res, err := tx.Exec(`UPDATE bank_transactions SET series_id=$1 WHERE id=$2`, seriesID, txID)
		if err != nil {
			return err
		}
		if n, err := res.RowsAffected(); err != nil {
			return err
		} else if n == 0 {
			return errTransactionGone
		}
		return tx.Commit()
	}

	// Welford's online algorithm for amount_mean/amount_stddev, avoiding a
	// rescan of every prior member transaction. M2 isn't persisted
	// separately; it's cheap to recover from the stored population
	// stddev, and the tiny float drift doesn't matter at this scale.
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

	if _, err := tx.Exec(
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

	// A series the user already resolved (POST /payment-series/:id/categorize)
	// carries its own category/clean_name - propagate it onto this newly-
	// attached transaction too (same *_manual flags a manual edit uses), so
	// it stays resolved through a later resync rather than reverting.
	if match.category.Valid {
		res, err := tx.Exec(
			`UPDATE bank_transactions SET series_id=$1,
			   category = CASE WHEN category_manual THEN category ELSE $2 END, category_manual=true,
			   clean_merchant_name = CASE WHEN clean_merchant_name_manual THEN clean_merchant_name ELSE COALESCE($3, clean_merchant_name) END,
			   clean_merchant_name_manual=true
			 WHERE id=$4`,
			match.id, match.category.String, match.cleanName, txID,
		)
		if err != nil {
			return err
		}
		if n, err := res.RowsAffected(); err != nil {
			return err
		} else if n == 0 {
			return errTransactionGone
		}
		return tx.Commit()
	}

	res, err := tx.Exec(`UPDATE bank_transactions SET series_id=$1 WHERE id=$2`, match.id, txID)
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil {
		return err
	} else if n == 0 {
		return errTransactionGone
	}
	return tx.Commit()
}

// UpdateSeriesFields partially updates a payment_series' category/clean_name
// and cascades the change onto every bank_transactions row currently in the
// series, with the same *_manual flags a direct per-transaction edit uses
// (see server/expenses.UpdateTransaction) so a later resync/recategorize
// doesn't revert it - same guarantee AttachTransactionToSeries already gives
// a transaction that joins the series later. Nil fields are left unchanged
// (COALESCE), matching UpdateTransaction's own partial-update contract at
// the single-row level - unlike CategorizePaymentSeries's all-fields-required
// write, this is meant for editing an already-resolved series, not just
// resolving a still-pending one.
func (s *Service) UpdateSeriesFields(seriesID uuid.UUID, category, cleanName *string) error {
	tx, err := s.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if _, err := tx.Exec(
		`UPDATE payment_series SET
		   category=COALESCE($1, category),
		   clean_name=COALESCE($2, clean_name),
		   status = CASE WHEN status IN ('pending', 'suggested', 'dismissed') THEN 'categorized' ELSE status END,
		   updated_at=now()
		 WHERE id=$3`,
		category, cleanName, seriesID,
	); err != nil {
		return err
	}
	if _, err := tx.Exec(
		`UPDATE bank_transactions SET
		   category=COALESCE($1, category),
		   category_manual = CASE WHEN $1::text IS NOT NULL THEN true ELSE category_manual END,
		   clean_merchant_name=COALESCE($2, clean_merchant_name),
		   clean_merchant_name_manual = CASE WHEN $2::text IS NOT NULL THEN true ELSE clean_merchant_name_manual END
		 WHERE series_id=$3`,
		category, cleanName, seriesID,
	); err != nil {
		return err
	}
	return tx.Commit()
}

// DetachSeriesFromItem is called once the item's own series_id has
// already been cleared/deleted (items.go) and recomputes the series'
// status from scratch rather than hardcoding one - setting 'dismissed'
// here would remove the series from linkable-payments entirely,
// permanently blocking a re-link after an accidental delete. Mirrors
// AttachTransactionToSeries's own promotion logic: keeps 'categorized' if
// the series already has its own resolved category, otherwise re-runs the
// occurrence/interval/categoryEligible check against one representative
// member transaction.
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
		// Best-effort: if this scan fails, categoryEligible defaults false
		// and this falls back to 'pending' - never worth failing over.
		_ = s.DB.QueryRow(
			`SELECT category, category_generic FROM bank_transactions
			 WHERE series_id = $1 ORDER BY booking_date DESC NULLS LAST LIMIT 1`,
			seriesID,
		).Scan(&repCategory, &repGeneric)
		categoryEligible := merchants.RecurringEligible(repCategory, repGeneric)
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
