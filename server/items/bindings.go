package items

import (
	"database/sql"
	"time"

	"github.com/google/uuid"
)

// CreateFromBinding creates a tracked item bound to a whole category,
// merchant, or keyword pattern instead of one specific payment_series -
// see 00012_item_bindings.sql and server/aggregate. No subtype row (no
// cadence/stock to store, same as CreateFromSeries in linking.go) and no
// stored price (always derived live by EnrichItems - the same bank-link
// price guard CHECK covers both linking mechanisms). Exactly one of
// bindingCategory/bindingMerchantID/bindingKeyword should be set, matching
// bindingKind - the DB CHECK constraint is the actual enforcement; this
// function trusts its caller the same way CreateFromSeries trusts its own
// arguments.
func CreateFromBinding(q Querier, userID uuid.UUID, itemType, name, category, bindingKind, bindingCategory string, bindingMerchantID uuid.NullUUID, bindingKeyword, planningVisibility string) (uuid.UUID, error) {
	itemID, err := uuid.NewRandom()
	if err != nil {
		return uuid.Nil, err
	}
	var categoryArg, keywordArg sql.NullString
	if bindingCategory != "" {
		categoryArg = sql.NullString{String: bindingCategory, Valid: true}
	}
	if bindingKeyword != "" {
		keywordArg = sql.NullString{String: bindingKeyword, Valid: true}
	}
	_, err = q.Exec(
		`INSERT INTO tracked_items (id, user_id, name, type, category, binding_kind, binding_category, binding_merchant_id, binding_keyword, created_at, planning_visibility)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
		itemID, userID, name, itemType, category, bindingKind, categoryArg, bindingMerchantID, keywordArg, time.Now().UTC(), planningVisibility,
	)
	if err != nil {
		return uuid.Nil, err
	}
	return itemID, nil
}

// AttachBinding binds an existing item to a whole category, merchant, or
// keyword pattern - the binding counterpart to linking.go's AttachSeries.
// Wipes the item's manual price (same bank-link price CHECK as a series
// link) and deletes whichever subtype row the item's type used, since both
// are meaningless once the item is pattern-bound (EnrichItems derives them
// live instead).
func AttachBinding(q Querier, itemID uuid.UUID, itemType, bindingKind, bindingCategory string, bindingMerchantID uuid.NullUUID, bindingKeyword string) error {
	var categoryArg, keywordArg sql.NullString
	if bindingCategory != "" {
		categoryArg = sql.NullString{String: bindingCategory, Valid: true}
	}
	if bindingKeyword != "" {
		keywordArg = sql.NullString{String: bindingKeyword, Valid: true}
	}
	_, err := q.Exec(
		`UPDATE tracked_items SET binding_kind=$1, binding_category=$2, binding_merchant_id=$3, binding_keyword=$4, price=NULL WHERE id=$5`,
		bindingKind, categoryArg, bindingMerchantID, keywordArg, itemID,
	)
	if err != nil {
		return err
	}
	if IsStockType(itemType) {
		_, err := q.Exec(`DELETE FROM item_stock_profiles WHERE item_id=$1`, itemID)
		return err
	}
	_, err = q.Exec(`DELETE FROM item_cadence_schedules WHERE item_id=$1`, itemID)
	return err
}

// DetachBinding reverts an item to manual tracking: clears all four
// binding_* columns, restores price, and seeds a fresh subtype row - the
// binding counterpart to linking.go's DetachSeries. All four binding
// columns must be nulled in the same UPDATE that restores price:
// tracked_items_price_bank_link_chk requires price IS NULL OR (series_id
// IS NULL AND binding_kind IS NULL), evaluated against the row's final
// state, so a single statement clearing both satisfies it.
func DetachBinding(q Querier, itemID uuid.UUID, itemType string, avgIntervalDays int, lastLogged, predictedNext time.Time, price *float64) error {
	if err := seedSubtypeRow(q, itemID, itemType, avgIntervalDays, lastLogged, predictedNext); err != nil {
		return err
	}
	_, err := q.Exec(
		`UPDATE tracked_items SET binding_kind=NULL, binding_category=NULL, binding_merchant_id=NULL, binding_keyword=NULL, price=$1 WHERE id=$2`,
		price, itemID,
	)
	return err
}
