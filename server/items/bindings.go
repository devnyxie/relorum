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
func CreateFromBinding(q Querier, userID uuid.UUID, itemType, name, category, bindingKind, bindingCategory string, bindingMerchantID uuid.NullUUID, bindingKeyword string) (uuid.UUID, error) {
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
		`INSERT INTO tracked_items (id, user_id, name, type, category, binding_kind, binding_category, binding_merchant_id, binding_keyword, created_at)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
		itemID, userID, name, itemType, category, bindingKind, categoryArg, bindingMerchantID, keywordArg, time.Now().UTC(),
	)
	if err != nil {
		return uuid.Nil, err
	}
	return itemID, nil
}
