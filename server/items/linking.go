package items

import (
	"math"
	"time"

	"github.com/google/uuid"
)

// This file owns the one piece of item-side logic that linkItemSeries,
// unlinkItemSeries, and trackPaymentSeries (server/items.go) all need:
// which subtype table (item_cadence_schedules vs item_stock_profiles) to
// create/drop when an item's bank-link state changes. The payment_series-
// side checks and status transitions stay in server/payments - a
// different entity's concern, not item-side state.

// CreateFromSeries inserts a new item pre-linked to seriesID - no
// price/interval fields (NULL for any bank-linked row, always computed
// live by EnrichItems) and no subtype row, for the same reason.
func CreateFromSeries(q Querier, userID, seriesID uuid.UUID, itemType, name, category, planningVisibility string) (uuid.UUID, error) {
	itemID, err := uuid.NewRandom()
	if err != nil {
		return uuid.Nil, err
	}
	_, err = q.Exec(
		`INSERT INTO tracked_items (id, user_id, name, type, category, series_id, created_at, planning_visibility)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
		itemID, userID, name, itemType, category, seriesID, time.Now().UTC(), planningVisibility,
	)
	if err != nil {
		return uuid.Nil, err
	}
	return itemID, nil
}

// AttachSeries links an existing item to seriesID: wipes the item's manual
// price and deletes whichever subtype row the item's type used - those
// columns are meaningless once bank-linked (EnrichItems derives them live
// instead), and a stale row would resurrect on a later unlink.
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

// seedSubtypeRow inserts a fresh cadence/stock-profile row for itemID so
// its derived cadence survives series_id/binding_kind going NULL - both
// subtype tables forbid a NULL interval. Shared by DetachSeries and
// bindings.go's DetachBinding: the two linking mechanisms differ in which
// tracked_items column they null, not in how a freshly-manual item's
// subtype row gets seeded. avgIntervalDays/lastLogged/predictedNext
// should be whatever EnrichItems was deriving a moment ago (the caller
// snapshots this before detaching).
func seedSubtypeRow(q Querier, itemID uuid.UUID, itemType string, avgIntervalDays int, lastLogged, predictedNext time.Time) error {
	if IsStockType(itemType) {
		// A bank-linked stock item never had a real min/max range - a
		// series' cadence is a single derived number. Synthesize a
		// starting +-15% band around it rather than leave no profile row;
		// the next real log recalibrates it via RecomputeStockStats.
		minDays := int(math.Round(float64(avgIntervalDays) * 0.85))
		if minDays < 1 {
			minDays = 1
		}
		maxDays := int(math.Round(float64(avgIntervalDays) * 1.15))
		if maxDays < minDays {
			maxDays = minDays
		}
		_, err := q.Exec(
			`INSERT INTO item_stock_profiles (item_id, interval_min_days, interval_max_days, last_logged, predicted_next) VALUES ($1,$2,$3,$4,$5)`,
			itemID, minDays, maxDays, lastLogged, predictedNext,
		)
		return err
	}
	_, err := q.Exec(
		`INSERT INTO item_cadence_schedules (item_id, interval_days, last_logged, predicted_next) VALUES ($1,$2,$3,$4)`,
		itemID, avgIntervalDays, lastLogged, predictedNext,
	)
	return err
}

// DetachSeries reverts an item to manual tracking: clears series_id,
// restores price, and inserts a fresh subtype row.
func DetachSeries(q Querier, itemID uuid.UUID, itemType string, avgIntervalDays int, lastLogged, predictedNext time.Time, price *float64) error {
	if err := seedSubtypeRow(q, itemID, itemType, avgIntervalDays, lastLogged, predictedNext); err != nil {
		return err
	}
	_, err := q.Exec(`UPDATE tracked_items SET series_id=NULL, price=$1 WHERE id=$2`, price, itemID)
	return err
}
