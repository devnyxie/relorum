package items

import (
	"math"
	"time"

	"github.com/google/uuid"
)

// This file owns the one piece of item-side logic that linkItemSeries,
// unlinkItemSeries, and trackPaymentSeries (server/items.go,
// server/payment_series_api.go) all need: which subtype table
// (item_cadence_schedules vs item_stock_profiles) to create/drop when an
// item's bank-link state changes. The payment_series-side checks
// (existence, collision, status transitions) and the
// server/payment_series.go call to revert a detached series' status stay
// in package main - they're genuinely a different entity's concern, not
// item-side state, and items can't import package main to share that DTO
// without a cycle.

// CreateFromSeries inserts a new item pre-linked to seriesID - no
// price/interval fields, since those columns are NULL for any bank-linked
// row (see tracked_items_price_bank_link_chk) and are always computed live
// by EnrichItems, never seeded at creation. No subtype row is created
// either, for the same reason.
func CreateFromSeries(q Querier, userID, seriesID uuid.UUID, itemType, name, category string) (uuid.UUID, error) {
	itemID, err := uuid.NewRandom()
	if err != nil {
		return uuid.Nil, err
	}
	_, err = q.Exec(
		`INSERT INTO tracked_items (id, user_id, name, type, category, series_id, created_at)
		 VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		itemID, userID, name, itemType, category, seriesID, time.Now().UTC(),
	)
	if err != nil {
		return uuid.Nil, err
	}
	return itemID, nil
}

// AttachSeries links an existing item to seriesID: wipes the item's manual
// price immediately (tracked_items_price_bank_link_chk enforces this from
// here on anyway) and deletes whichever subtype row the item's type used -
// those columns are meaningless the moment the item is bank-linked
// (EnrichItems derives them live from the series instead), and leaving a
// stale row behind would resurrect it on a later unlink.
func AttachSeries(q Querier, itemID uuid.UUID, itemType string, seriesID uuid.UUID) error {
	if _, err := q.Exec(`UPDATE tracked_items SET series_id=$1, price=NULL WHERE id=$2`, seriesID, itemID); err != nil {
		return err
	}
	if IsStockType(itemType) {
		_, err := q.Exec(`DELETE FROM item_stock_profiles WHERE item_id=$1`, itemID)
		return err
	}
	_, err := q.Exec(`DELETE FROM item_cadence_schedules WHERE item_id=$1`, itemID)
	return err
}

// DetachSeries reverts an item to manual tracking: clears series_id,
// restores price from the given snapshot, and inserts a fresh subtype row
// for whichever type the item is - both subtype tables forbid a NULL
// interval, so the item needs a real row the moment series_id goes NULL.
// avgIntervalDays/lastLogged/predictedNext/price should be whatever
// EnrichItems was deriving for the item a moment ago (the caller snapshots
// this before detaching, rather than this function duplicating that
// derivation).
func DetachSeries(q Querier, itemID uuid.UUID, itemType string, avgIntervalDays int, lastLogged, predictedNext time.Time, price *float64) error {
	if IsStockType(itemType) {
		// A bank-linked stock item never had a real min/max range - a
		// series' cadence is a single derived number, not a band.
		// Synthesize a starting +-15% band around it (the same tolerance
		// ratio payment_series.go uses for amount clustering) rather than
		// leave the item without a profile row at all - the next real log
		// recalibrates it via RecomputeStockStats anyway.
		minDays := int(math.Round(float64(avgIntervalDays) * 0.85))
		if minDays < 1 {
			minDays = 1
		}
		maxDays := int(math.Round(float64(avgIntervalDays) * 1.15))
		if maxDays < minDays {
			maxDays = minDays
		}
		if _, err := q.Exec(
			`INSERT INTO item_stock_profiles (item_id, interval_min_days, interval_max_days, last_logged, predicted_next) VALUES ($1,$2,$3,$4,$5)`,
			itemID, minDays, maxDays, lastLogged, predictedNext,
		); err != nil {
			return err
		}
	} else {
		if _, err := q.Exec(
			`INSERT INTO item_cadence_schedules (item_id, interval_days, last_logged, predicted_next) VALUES ($1,$2,$3,$4)`,
			itemID, avgIntervalDays, lastLogged, predictedNext,
		); err != nil {
			return err
		}
	}
	_, err := q.Exec(`UPDATE tracked_items SET series_id=NULL, price=$1 WHERE id=$2`, price, itemID)
	return err
}
