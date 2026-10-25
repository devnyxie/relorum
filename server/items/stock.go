package items

import (
	"database/sql"
	"fmt"
	"math"
	"time"

	"github.com/google/uuid"
)

// MaxStockCount is a sanity cap on real consumable/durable stock quantity -
// nothing deeper than "don't let this drift into tracking a warehouse."
// Enforced both when logging a new stock purchase and when directly
// correcting the count.
const MaxStockCount = 50

// StockRow is a consumable/durable item: a learned min/max day range
// (recalibrated from real usage gaps), a purchase/consume/backup count
// derived from item_events, no fixed due date. See
// server/db/migrations/00004_tracked_items.sql's item_stock_profiles table.
type StockRow struct {
	Core
	Type          string
	MinDays       int
	MaxDays       int
	LastLogged    time.Time
	PredictedNext time.Time
}

// LoadOwnedStock loads a consumable/durable item's full row, scoped to
// userID. Returns ErrWrongType if the item isn't consumable/durable, and
// ErrNoStockRange if - unexpectedly - it has no profile row.
func LoadOwnedStock(q Querier, userID, itemID uuid.UUID) (*StockRow, error) {
	var r StockRow
	var minDays, maxDays sql.NullInt64
	var lastLogged, predictedNext sql.NullTime
	err := q.QueryRow(
		`SELECT ti.id, ti.name, ti.type, ti.page, ti.price,
		        sp.interval_min_days, sp.interval_max_days, sp.last_logged, sp.predicted_next
		 FROM tracked_items ti LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id
		 WHERE ti.id=$1 AND ti.user_id=$2`,
		itemID, userID,
	).Scan(&r.ID, &r.Name, &r.Type, &r.Page, &r.Price,
		&minDays, &maxDays, &lastLogged, &predictedNext)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if !IsStockType(r.Type) {
		return nil, ErrWrongType
	}
	if !minDays.Valid || !maxDays.Valid {
		return nil, ErrNoStockRange
	}
	r.MinDays = int(minDays.Int64)
	r.MaxDays = int(maxDays.Int64)
	r.LastLogged = lastLogged.Time
	r.PredictedNext = predictedNext.Time
	return &r, nil
}

// ExtendIntervalIncrement widens a stock range's max bound by 20% of its
// current width, floored at 3 days - the "still have some left? we'll
// stretch the estimate" nudge, so a single overrun doesn't require an
// oddly small extension on a narrow range.
func ExtendIntervalIncrement(minDays, maxDays int) int {
	inc := int(math.Round(0.2 * float64(maxDays-minDays)))
	if inc < 3 {
		inc = 3
	}
	return inc
}

// RecomputeStockStats re-derives a consumable/durable item's day-based
// interval estimate after a log/edit/delete of a real cycle event, by
// blending the observed elapsed time into the *existing* range rather
// than overwriting it. cycleKind scopes the query to the type's real
// cycle event - 'purchase'/'adjustment' rows are excluded, or a restock/
// correction would masquerade as a real usage-cadence data point.
func RecomputeStockStats(q Querier, itemID uuid.UUID, fallbackMinDays, fallbackMaxDays int, cycleKind string) error {
	// A consumable whose use is never logged (bought at the bank, say) runs
	// out on the rhythm it's bought on.
	if cycleKind == "consumed" {
		var logsUse bool
		if err := q.QueryRow(`SELECT EXISTS(SELECT 1 FROM item_events WHERE item_id=$1 AND kind='consumed')`, itemID).Scan(&logsUse); err != nil {
			return err
		}
		if !logsUse {
			cycleKind = "purchase"
		}
	}
	// DISTINCT occurred_at, not one row per event: logging several units in
	// one occasion is legitimate but still a single occasion - counting it
	// as a same-day data point would insert a spurious 0-day gap.
	rows, err := q.Query(
		`SELECT DISTINCT occurred_at FROM item_events WHERE item_id=$1 AND kind=$2 ORDER BY occurred_at DESC LIMIT 2`,
		itemID, cycleKind,
	)
	if err != nil {
		return err
	}
	defer rows.Close()
	var dates []time.Time
	for rows.Next() {
		var d time.Time
		if err := rows.Scan(&d); err != nil {
			continue
		}
		dates = append(dates, d.UTC())
	}
	if len(dates) == 0 {
		return nil
	}
	lastLogged := dates[0]

	minDays, maxDays := fallbackMinDays, fallbackMaxDays
	if len(dates) >= 2 {
		elapsed := int(dates[0].Sub(dates[1]).Hours() / 24)
		if elapsed < 1 {
			elapsed = 1
		}
		oldCenter := (fallbackMinDays + fallbackMaxDays) / 2
		// Split the width asymmetrically (floor/remainder) rather than
		// dividing by 2 on both sides, so an odd-width range doesn't
		// silently shrink by a day on every recalibration.
		widthLow := (fallbackMaxDays - fallbackMinDays) / 2
		widthHigh := (fallbackMaxDays - fallbackMinDays) - widthLow
		newCenter := int(math.Round(0.7*float64(oldCenter) + 0.3*float64(elapsed)))
		minDays = newCenter - widthLow
		maxDays = newCenter + widthHigh
		if minDays < 1 {
			minDays = 1
			maxDays = minDays + widthLow + widthHigh
		}
	}

	predictedNext := lastLogged.AddDate(0, 0, maxDays)
	_, err = q.Exec(
		`UPDATE item_stock_profiles SET interval_min_days=$1, interval_max_days=$2, last_logged=$3, predicted_next=$4 WHERE item_id=$5`,
		minDays, maxDays, lastLogged, predictedNext, itemID,
	)
	return err
}

// stockLedgerCounts returns the raw, unfloored components of an item's
// derived stock ledger: how many purchase/cycleKind/adjustment rows it has.
// Shared by CurrentStockCount (which floors the difference for display) and
// StockDeleteEvent (which needs the raw numbers to check whether removing a
// specific row would drive the ledger negative).
func stockLedgerCounts(q Querier, itemID uuid.UUID, cycleKind string) (purchaseCount, cycleCount, adjustmentCount int, err error) {
	err = q.QueryRow(
		`SELECT
		     count(*) FILTER (WHERE kind = 'purchase'),
		     count(*) FILTER (WHERE kind = $2),
		     count(*) FILTER (WHERE kind = 'adjustment')
		 FROM item_events WHERE item_id=$1`,
		itemID, cycleKind,
	).Scan(&purchaseCount, &cycleCount, &adjustmentCount)
	return purchaseCount, cycleCount, adjustmentCount, err
}

// CurrentStockCount computes an item's live derived stock count:
// count(purchase) - count(cycleKind) - count(adjustment), floored at 0.
func CurrentStockCount(q Querier, itemID uuid.UUID, cycleKind string) (int, error) {
	purchaseCount, cycleCount, adjustmentCount, err := stockLedgerCounts(q, itemID, cycleKind)
	if err != nil {
		return 0, err
	}
	count := purchaseCount - cycleCount - adjustmentCount
	if count < 0 {
		count = 0
	}
	return count, nil
}

func stockMidpoint(minDays, maxDays int) int {
	return (minDays + maxDays) / 2
}

// StockCreate inserts a new consumable/durable item. anchorDate always
// represents a real past event ("First logged"/"Last replaced"), so it
// always seeds last_logged and a real item_events row; predictedNext is
// anchor+maxDays (the "should really have refilled/replaced by" end of the
// range, not the averaged midpoint).
func StockCreate(q Querier, userID uuid.UUID, itemType, name, currency string, page sql.NullString, price *float64, minDays, maxDays int, anchorDate time.Time, planningVisibility string) (uuid.UUID, error) {
	predictedNext := anchorDate.AddDate(0, 0, maxDays)

	itemID, err := uuid.NewRandom()
	if err != nil {
		return uuid.Nil, err
	}
	if _, err := q.Exec(
		`INSERT INTO tracked_items (id, user_id, name, type, page, price, created_at, planning_visibility, currency)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
		itemID, userID, name, itemType, page, price, time.Now().UTC(), planningVisibility, currency,
	); err != nil {
		return uuid.Nil, err
	}
	if _, err := q.Exec(
		`INSERT INTO item_stock_profiles (item_id, interval_min_days, interval_max_days, last_logged, predicted_next) VALUES ($1,$2,$3,$4,$5)`,
		itemID, minDays, maxDays, anchorDate, predictedNext,
	); err != nil {
		return uuid.Nil, err
	}
	// Consumable's seed event is a 'purchase', not EventKindForType's
	// 'consumed' - the anchor date represents "1 unit on hand as of here,"
	// so a freshly created consumable starts at stockCount=1 rather than
	// 0/out-of-stock. Durable's seed event is its real cycle kind
	// ('replacement'), unchanged.
	seedKind := EventKindForType(itemType)
	if itemType == "consumable" {
		seedKind = "purchase"
	}
	if _, err := InsertEvent(q, itemID, anchorDate, seedKind, price, sql.NullString{}); err != nil {
		return uuid.Nil, err
	}
	return itemID, nil
}

// StockUpdate edits a manually-tracked consumable/durable's
// name/page/price/range/planningVisibility - a direct manual edit,
// so it doesn't go through RecomputeStockStats' usage-derived blending.
// minDays/maxDays nil means "leave unchanged" (partial PATCH); providing
// either validates both together.
func StockUpdate(q Querier, userID, itemID uuid.UUID, name string, page sql.NullString, price *float64, minDays, maxDays *int, planningVisibility string) error {
	row, err := LoadOwnedStock(q, userID, itemID)
	if err != nil {
		return err
	}
	newMin, newMax := row.MinDays, row.MaxDays
	if minDays != nil || maxDays != nil {
		if minDays == nil || *minDays <= 0 {
			return ErrIntervalMinRequired
		}
		if maxDays == nil || *maxDays < *minDays {
			return ErrIntervalMaxRequired
		}
		newMin, newMax = *minDays, *maxDays
	}
	price, err = editablePrice(q, itemID, row.Price, price, false)
	if err != nil {
		return err
	}
	predictedNext := row.LastLogged.AddDate(0, 0, newMax)

	res, err := q.Exec(
		`UPDATE tracked_items SET name=$1, page=$2, price=$3, planning_visibility=$4 WHERE id=$5 AND user_id=$6`,
		name, page, price, planningVisibility, itemID, userID,
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	_, err = q.Exec(
		`UPDATE item_stock_profiles SET interval_min_days=$1, interval_max_days=$2, predicted_next=$3 WHERE item_id=$4`,
		newMin, newMax, predictedNext, itemID,
	)
	return err
}

// StockLogEvent appends a real cycle event (consumed/replacement) and
// recalibrates the range from it. Unlike cadence items, there's no
// once-per-period guard here - a stock item has no fixed cadence to
// violate, so logging several times in a row is legitimate. Consumable is
// the one type with a genuine discrete stock count (see usesQuantityStock
// in lib/domain.ts), so it alone is guarded against logging past 0;
// durable's "replacement" cycle event isn't stock-depleting the same way
// and has no count of its own to run out of.
func StockLogEvent(q Querier, userID, itemID uuid.UUID, occurredAt time.Time, price *float64, notes sql.NullString) (uuid.UUID, error) {
	row, err := LoadOwnedStock(q, userID, itemID)
	if err != nil {
		return uuid.Nil, err
	}
	cycleKind := EventKindForType(row.Type)
	if row.Type == "consumable" {
		currentCount, err := CurrentStockCount(q, itemID, cycleKind)
		if err != nil {
			return uuid.Nil, err
		}
		if currentCount <= 0 {
			return uuid.Nil, ErrOutOfStock
		}
	}
	eventID, err := InsertEvent(q, itemID, occurredAt, cycleKind, price, notes)
	if err != nil {
		return uuid.Nil, err
	}
	if err := RecomputeStockStats(q, itemID, row.MinDays, row.MaxDays, cycleKind); err != nil {
		return uuid.Nil, err
	}
	return eventID, nil
}

// StockUpdateEvent corrects an already-logged cycle event's
// date/price/notes and recalibrates the range from what remains.
func StockUpdateEvent(q Querier, userID, itemID, eventID uuid.UUID, occurredAt time.Time, price *float64, notes sql.NullString) error {
	row, err := LoadOwnedStock(q, userID, itemID)
	if err != nil {
		return err
	}
	res, err := q.Exec(
		`UPDATE item_events SET occurred_at=$1, price=$2, notes=$3 WHERE id=$4 AND item_id=$5`,
		occurredAt, price, notes, eventID, itemID,
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrEventNotFound
	}
	return RecomputeStockStats(q, itemID, row.MinDays, row.MaxDays, EventKindForType(row.Type))
}

// StockDeleteEvent removes a logged event and recalibrates from what
// remains. Refuses to delete an item's only remaining history entry.
// Separately, per type:
//   - durable has no "purchase" concept - its cycle-kind ("replacement") row
//     is the only anchor RecomputeStockStats has to work from, so the sole
//     remaining one can't be deleted (unchanged from before).
//   - consumable's stock count is a real ledger (purchase - consumed -
//     adjustment, see CurrentStockCount): deleting a "consumed"/"adjustment"
//     row only ever increases that count, so it's always safe; deleting a
//     "purchase" row is only unsafe if usage/adjustments already logged
//     against it would then outnumber what's left.
func StockDeleteEvent(q Querier, userID, itemID, eventID uuid.UUID) error {
	row, err := LoadOwnedStock(q, userID, itemID)
	if err != nil {
		return err
	}
	eventCount, err := CountEvents(q, itemID)
	if err != nil {
		return err
	}
	if eventCount <= 1 {
		return ErrLastEvent
	}

	cycleKind := EventKindForType(row.Type)
	var deletingKind string
	if err := q.QueryRow(`SELECT kind FROM item_events WHERE id=$1 AND item_id=$2`, eventID, itemID).Scan(&deletingKind); err != nil {
		if err == sql.ErrNoRows {
			return ErrEventNotFound
		}
		return err
	}

	if row.Type == "consumable" {
		if deletingKind == "purchase" {
			purchaseCount, cycleCount, adjustmentCount, err := stockLedgerCounts(q, itemID, cycleKind)
			if err != nil {
				return err
			}
			if (purchaseCount-1)-cycleCount-adjustmentCount < 0 {
				return ErrPurchaseCoversLoggedUsage
			}
		}
	} else if deletingKind == cycleKind {
		var cycleCount int
		if err := q.QueryRow(`SELECT count(*) FROM item_events WHERE item_id=$1 AND kind=$2`, itemID, cycleKind).Scan(&cycleCount); err != nil {
			return err
		}
		if cycleCount <= 1 {
			return ErrLastCycleEvent
		}
	}

	if err := DeleteEventRow(q, itemID, eventID); err != nil {
		return err
	}
	return RecomputeStockStats(q, itemID, row.MinDays, row.MaxDays, cycleKind)
}

// StockExtendInterval widens a range when the estimate ran out before the
// real thing did ("used slower than expected") - a range correction, not a
// logged event: inserts no item_events row, last_logged/min_days are
// untouched.
func StockExtendInterval(q Querier, userID, itemID uuid.UUID) error {
	row, err := LoadOwnedStock(q, userID, itemID)
	if err != nil {
		return err
	}
	newMaxDays := row.MaxDays + ExtendIntervalIncrement(row.MinDays, row.MaxDays)
	predictedNext := row.LastLogged.AddDate(0, 0, newMaxDays)
	_, err = q.Exec(
		`UPDATE item_stock_profiles SET interval_max_days=$1, predicted_next=$2 WHERE item_id=$3`,
		newMaxDays, predictedNext, itemID,
	)
	return err
}

// ErrStockCapExceeded is returned when a purchase/count-adjustment would
// push (or already puts) the derived stock count past MaxStockCount.
type ErrStockCapExceeded struct{}

func (ErrStockCapExceeded) Error() string {
	return fmt.Sprintf("stock count can't exceed %d", MaxStockCount)
}

// ErrCountExceedsStock is returned by StockAdjustCount when the requested
// count is higher than the current derived count - increasing stock this
// way would misrepresent spend history; use StockAddPurchase instead.
var ErrCountExceedsStock = fmt.Errorf("count can't exceed the current stock count - log a real purchase instead")

// ErrOutOfStock is returned by StockLogEvent for a consumable whose derived
// stock count is already 0 - logging another "consumed" event would drive
// the real (purchase-minus-consumed) count negative while the count shown
// to the user stays clamped at 0, silently desyncing the two. Log a
// purchase (StockAddPurchase) before using another unit.
var ErrOutOfStock = fmt.Errorf("out of stock - log a purchase before using another")

// StockAddPurchase records that quantity unit(s) have been bought, adding
// to real derived stock - each unit is its own item_events row (so it shows
// up in history/spend totals individually) rather than a single row with a
// quantity field.
func StockAddPurchase(q Querier, userID, itemID uuid.UUID, occurredAt time.Time, price *float64, notes sql.NullString, quantity int) error {
	row, err := LoadOwnedStock(q, userID, itemID)
	if err != nil {
		return err
	}
	cycleKind := EventKindForType(row.Type)
	currentCount, err := CurrentStockCount(q, itemID, cycleKind)
	if err != nil {
		return err
	}
	if currentCount+quantity > MaxStockCount {
		return ErrStockCapExceeded{}
	}
	for i := 0; i < quantity; i++ {
		// The given price (if any) is attached to the first unit's row
		// only, not repeated across all of them - it's "what this purchase
		// cost," not a per-unit price.
		var unitPrice *float64
		if i == 0 {
			unitPrice = price
		}
		if _, err := InsertEvent(q, itemID, occurredAt, "purchase", unitPrice, notes); err != nil {
			return err
		}
	}
	return nil
}

// StockAdjustCount directly corrects the derived stock count downward by
// inserting kind='adjustment' rows - visible in history but excluded from
// RecomputeStockStats. Rejects an increase, which would manufacture stock
// without a real purchase; StockAddPurchase is for that.
func StockAdjustCount(q Querier, userID, itemID uuid.UUID, count int, today time.Time) error {
	row, err := LoadOwnedStock(q, userID, itemID)
	if err != nil {
		return err
	}
	cycleKind := EventKindForType(row.Type)
	currentCount, err := CurrentStockCount(q, itemID, cycleKind)
	if err != nil {
		return err
	}
	if count > currentCount {
		return ErrCountExceedsStock
	}
	toAdjust := currentCount - count
	for i := 0; i < toAdjust; i++ {
		if _, err := InsertEvent(q, itemID, today, "adjustment", nil, sql.NullString{}); err != nil {
			return err
		}
	}
	return nil
}
