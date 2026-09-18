package items

// This file owns SetIcon: the icon-override write path added by
// 00021_item_icons.sql. Icon choice is purely cosmetic/display metadata -
// nothing in this package's business logic filters or aggregates by icon
// - and it applies identically regardless of item type or bank-link
// status, unlike UpdateBasicFields/StockUpdate/CadenceUpdate, which vary
// by exactly that. That's why it's its own narrow write path (mirroring
// linking.go's separation from core.go) rather than threaded through the
// type/link-state branching server/items.go's updateItem already does.

import (
	"database/sql"
	"errors"
	"regexp"

	"github.com/google/uuid"
)

// iconKeyPattern mirrors tracked_items_icon_key's DB-level CHECK
// (00021_item_icons.sql) - validated here too so a malformed key produces
// a clean 400 instead of surfacing as a raw constraint-violation 500 from
// mapItemError's default case.
var iconKeyPattern = regexp.MustCompile(`^[a-z]+:[a-z0-9_-]+$`)

// ErrInvalidIconKey is returned when iconKey doesn't match the catalog key
// format (e.g. "brand:netflix").
var ErrInvalidIconKey = errors.New("invalid icon key")

// SetIcon overrides itemID's display icon - iconKey selects a built-in
// catalog icon (an opaque key the frontend catalog defines and looks up,
// see lib/icon-map.ts's resolveIconByKey), customIconID selects one of the
// user's own uploaded icons instead; passing neither (both NullString/
// NullUUID invalid) clears the override, reverting to the auto-derived
// icon.
func SetIcon(q Querier, userID, itemID uuid.UUID, iconKey sql.NullString, customIconID uuid.NullUUID) error {
	if iconKey.Valid && customIconID.Valid {
		return ErrIconConflict
	}
	if iconKey.Valid && !iconKeyPattern.MatchString(iconKey.String) {
		return ErrInvalidIconKey
	}
	if customIconID.Valid {
		var owned bool
		if err := q.QueryRow(
			`SELECT EXISTS(SELECT 1 FROM custom_icons WHERE id=$1 AND user_id=$2)`,
			customIconID.UUID, userID,
		).Scan(&owned); err != nil {
			return err
		}
		if !owned {
			return ErrCustomIconNotFound
		}
	}
	res, err := q.Exec(
		`UPDATE tracked_items SET icon_key=$1, custom_icon_id=$2 WHERE id=$3 AND user_id=$4`,
		iconKey, customIconID, itemID, userID,
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}
