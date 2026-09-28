// Package items holds the tracked-item domain: two genuinely different
// shapes (fixed-cadence subscription/obligation items in cadence.go, and
// learned-range consumable/durable items in stock.go) sharing a small
// supertype core (this file), the item-series linking cluster
// (linking.go), and the unified response shape both feed into (enrich.go).
//
// Pure domain logic, no echo import - server/items.go owns HTTP parsing/
// auth/encoding and calls into this package, which is what makes these
// functions callable directly from a test against a real Postgres.
package items

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
)

// ErrNotFound is returned when an item doesn't exist or isn't owned by the
// requesting user - callers map this to a 404.
var ErrNotFound = errors.New("item not found")

// ErrBankLinked is returned by a mutation that only makes sense for a
// manually-tracked item, when attempted against an item whose cadence/price
// are instead derived live from a linked payment_series - see EnrichItems.
var ErrBankLinked = errors.New("this item is tracked automatically from linked bank payments")

// ErrWrongType is returned when a cadence-only or stock-only operation is
// attempted against an item of the other group.
var ErrWrongType = errors.New("item type does not support this operation")

// ErrNoStockRange guards a data-integrity anomaly: a non-bank-linked
// consumable/durable item with no item_stock_profiles row at all. Shouldn't
// happen (every write path that creates such an item creates both rows in
// the same transaction), but it's cheap to check and clearer than a nil
// dereference if it ever does.
var ErrNoStockRange = errors.New("item has no stock range set yet")

// ErrEventNotFound is returned when a history entry doesn't exist (or
// doesn't belong to the given item).
var ErrEventNotFound = errors.New("history entry not found")

// ErrIconConflict is returned when an icon override attempts to set both
// a catalog key and a custom icon id at once - see SetIcon and
// tracked_items_icon_chk (00021_item_icons.sql).
var ErrIconConflict = errors.New("an item can have at most one icon override at a time")

// ErrCustomIconNotFound is returned when a custom icon id isn't owned by
// the requesting user (or doesn't exist).
var ErrCustomIconNotFound = errors.New("custom icon not found")

// ErrLastEvent is returned when deleting an item's only remaining history
// entry is attempted - delete the whole item instead.
var ErrLastEvent = errors.New("can't delete an item's only history entry - delete the item instead")

// ErrIntervalMinRequired/ErrIntervalMaxRequired/ErrIntervalDaysRequired/
// ErrPriceRequired are update-time validation errors, matching the
// distinct wording server/items.go's updateItem handler has always used
// (create-time validation keeps its own, differently-worded messages,
// mentioning the item type by name - see items.go's createItem).
var ErrIntervalMinRequired = errors.New("intervalMinDays must be positive")
var ErrIntervalMaxRequired = errors.New("intervalMaxDays must be set and >= intervalMinDays")
var ErrIntervalDaysRequired = errors.New("intervalDays must be positive")
var ErrPriceRequired = errors.New("price is required for subscriptions and obligations")

// ErrLastCycleEvent is returned when deleting a durable item's last real
// cycle-kind entry (replacement) is attempted - durables have no separate
// "purchase" concept, so that's the only anchor stock recalibration has to
// derive a range from. Consumables use ErrPurchaseCoversLoggedUsage instead
// (see StockDeleteEvent) since their ledger has a "purchase" side too.
var ErrLastCycleEvent = errors.New("can't delete an item's last real log entry - it's what the stock estimate is based on")

// ErrPurchaseCoversLoggedUsage is returned when deleting a consumable's
// purchase entry would leave more usage/adjustments logged than purchases
// to cover them - the derived stock count (see CurrentStockCount) would go
// negative. Unlike ErrLastCycleEvent this isn't about "the last one of its
// kind": any purchase row can trip it if what's already logged against it
// (consumed/adjustment rows) needs it to still be there.
var ErrPurchaseCoversLoggedUsage = errors.New("can't delete this purchase - usage/adjustments already logged against it would push the stock count below zero")

// Querier is the minimal *sql.DB/*sql.Tx surface every function in this
// package needs - satisfied by both, so a caller can load and mutate inside
// whatever transaction it already has open, without this package ever
// needing to know which one it got.
type Querier interface {
	QueryRow(query string, args ...any) *sql.Row
	Query(query string, args ...any) (*sql.Rows, error)
	Exec(query string, args ...any) (sql.Result, error)
}

// Core holds the supertype fields every tracked item has regardless of type
// - see server/db/migrations/00004_tracked_items.sql's tracked_items table.
// SeriesID and the four Binding* fields are the two linking mechanisms
// added by 00012_item_bindings.sql - mutually exclusive at the DB level
// (tracked_items_one_link_chk), never both valid on the same row.
type Core struct {
	ID       uuid.UUID
	Name     string
	Category string
	Page     sql.NullString
	Price    sql.NullFloat64
	SeriesID uuid.NullUUID

	BindingKind       sql.NullString
	BindingCategory   sql.NullString
	BindingMerchantID uuid.NullUUID
	BindingKeyword    sql.NullString

	// IconKey/CustomIconID are the two icon-override mechanisms added by
	// 00021_item_icons.sql - mutually exclusive at the DB level
	// (tracked_items_icon_chk), never both valid on the same row. Both
	// invalid means "use the auto-derived icon" (lib/icon-map.ts's
	// resolveItemIcon), today's unchanged default.
	IconKey      sql.NullString
	CustomIconID uuid.NullUUID

	// PlanningVisibility is one of "auto"/"always"/"never"
	// (00022_item_planning_visibility.sql), NOT NULL DEFAULT 'auto' - see
	// ShowInPlanning for how it resolves.
	PlanningVisibility string
}

// IsLinked reports whether this item's price/cadence are derived live from
// real bank data - either a single linked series, or a category/merchant/
// keyword binding - rather than set manually.
func (c Core) IsLinked() bool {
	return c.SeriesID.Valid || c.BindingKind.Valid
}

// IsBindingTracked reports whether this item's price/cadence are derived
// from aggregating a whole category/merchant/keyword's bank transactions,
// rather than one specific scheduled obligation - see ShowInPlanning.
func (c Core) IsBindingTracked() bool {
	return c.BindingKind.Valid
}

// ShowInPlanning resolves PlanningVisibility into whether this item should
// surface on a "planning" view (Calendar, Due Soon, and any future one) -
// computed once here so no caller re-derives the rule. A binding-tracked
// item aggregates live bank spend rather than representing one real
// scheduled obligation, so its predictedNext is frequently a fabricated
// placeholder (see enrich.go's PredictionConfidence) - not worth cluttering
// a calendar with by default.
func (c Core) ShowInPlanning() bool {
	switch c.PlanningVisibility {
	case "always":
		return true
	case "never":
		return false
	default: // "auto"
		return !c.IsBindingTracked()
	}
}

// IsValidPlanningVisibility reports whether v is one of the three values
// tracked_items_planning_visibility_chk allows.
func IsValidPlanningVisibility(v string) bool {
	switch v {
	case "auto", "always", "never":
		return true
	default:
		return false
	}
}

// RequireNotBankLinked rejects a mutation that only applies to a manually-
// tracked item - covers both linking mechanisms despite the name (kept for
// the existing ErrBankLinked message/call sites; see IsLinked).
func (c Core) RequireNotBankLinked() error {
	if c.IsLinked() {
		return ErrBankLinked
	}
	return nil
}

// Row is the supertype-plus-type view used to decide which type-specific
// loader a caller should dispatch to, before either subtype's fields are
// loaded - see LoadOwned.
type Row struct {
	Core
	Type string
}

// LoadOwned loads an item's supertype fields and type, scoped to userID.
// Applies no bank-link guard - linking needs the raw link state itself as
// its guard condition, so guarding is left to callers that want it (see
// Core.RequireNotBankLinked, used by LoadOwnedCadence/LoadOwnedStock).
func LoadOwned(q Querier, userID, itemID uuid.UUID) (*Row, error) {
	var r Row
	err := q.QueryRow(
		`SELECT id, name, type, category, page, price, series_id,
		        binding_kind, binding_category, binding_merchant_id, binding_keyword,
		        icon_key, custom_icon_id, planning_visibility
		 FROM tracked_items WHERE id=$1 AND user_id=$2`,
		itemID, userID,
	).Scan(&r.ID, &r.Name, &r.Type, &r.Category, &r.Page, &r.Price, &r.SeriesID,
		&r.BindingKind, &r.BindingCategory, &r.BindingMerchantID, &r.BindingKeyword,
		&r.IconKey, &r.CustomIconID, &r.PlanningVisibility)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &r, nil
}

// UpdateBasicFields updates the name/category/page/planningVisibility
// fields every item type shares, regardless of bank-link status - a
// bank-linked item's cadence/price are derived live from its series, so
// this is its whole update; each type's fuller update also calls this for
// a manually-tracked item.
func UpdateBasicFields(q Querier, userID, itemID uuid.UUID, name, category string, page sql.NullString, planningVisibility string) error {
	res, err := q.Exec(
		`UPDATE tracked_items SET name=$1, category=$2, page=$3, planning_visibility=$4 WHERE id=$5 AND user_id=$6`,
		name, category, page, planningVisibility, itemID, userID,
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// Delete removes an item (cascading to its subtype row and event history)
// and reports whether it was bank-linked, so the caller can decide whether
// to revert the payment series it was linked to.
func Delete(q Querier, userID, itemID uuid.UUID) (seriesID uuid.NullUUID, err error) {
	err = q.QueryRow(`DELETE FROM tracked_items WHERE id=$1 AND user_id=$2 RETURNING series_id`, itemID, userID).Scan(&seriesID)
	if err == sql.ErrNoRows {
		return uuid.NullUUID{}, ErrNotFound
	}
	return seriesID, err
}

// IsCadenceType reports whether t is a fixed-interval item type
// (subscription/obligation) - see item_cadence_schedules.
func IsCadenceType(t string) bool {
	return t == "subscription" || t == "obligation"
}

// IsStockType reports whether t is a learned-range item type
// (consumable/durable) - see item_stock_profiles.
func IsStockType(t string) bool {
	return t == "consumable" || t == "durable"
}

// EventKindForType maps an item type to the item_events.kind value its real
// "cycle" log represents (see 00004_tracked_items.sql's kind CHECK).
// Exported: also called from server/devseed.go's seed data.
func EventKindForType(itemType string) string {
	switch itemType {
	case "subscription":
		return "renewal"
	case "durable":
		return "replacement"
	case "obligation":
		return "payment"
	default:
		return "consumed"
	}
}

// InsertEvent appends one item_events row and returns its id.
func InsertEvent(q Querier, itemID uuid.UUID, occurredAt time.Time, kind string, price *float64, notes sql.NullString) (uuid.UUID, error) {
	eventID, err := uuid.NewRandom()
	if err != nil {
		return uuid.Nil, err
	}
	_, err = q.Exec(
		`INSERT INTO item_events (id, item_id, occurred_at, kind, price, notes, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		eventID, itemID, occurredAt, kind, price, notes, time.Now().UTC(),
	)
	if err != nil {
		return uuid.Nil, err
	}
	return eventID, nil
}

// CountEvents returns how many item_events rows exist for itemID.
func CountEvents(q Querier, itemID uuid.UUID) (int, error) {
	var n int
	err := q.QueryRow(`SELECT count(*) FROM item_events WHERE item_id=$1`, itemID).Scan(&n)
	return n, err
}

// DeleteEventRow deletes one item_events row by id, scoped to itemID.
// Returns ErrEventNotFound if no such row exists.
func DeleteEventRow(q Querier, itemID, eventID uuid.UUID) error {
	res, err := q.Exec(`DELETE FROM item_events WHERE id=$1 AND item_id=$2`, eventID, itemID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrEventNotFound
	}
	return nil
}

func NullStringPtr(s sql.NullString) *string {
	if !s.Valid {
		return nil
	}
	return &s.String
}

func NullFloatPtr(f sql.NullFloat64) *float64 {
	if !f.Valid {
		return nil
	}
	return &f.Float64
}

func NullIntPtr(i sql.NullInt64) *int {
	if !i.Valid {
		return nil
	}
	v := int(i.Int64)
	return &v
}

// UUIDInClause builds a "$N,$N+1,..." placeholder list for an IN (...)
// clause plus its matching args, starting at startIdx.
func UUIDInClause(startIdx int, ids []uuid.UUID) (string, []any) {
	placeholders := make([]string, len(ids))
	args := make([]any, len(ids))
	for i, id := range ids {
		placeholders[i] = fmt.Sprintf("$%d", startIdx+i)
		args[i] = id
	}
	return strings.Join(placeholders, ","), args
}
