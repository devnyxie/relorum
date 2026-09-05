// Package items holds the tracked-item domain: two genuinely different
// shapes (fixed-cadence subscription/obligation items in cadence.go, and
// learned-range consumable/durable items in stock.go) sharing a small
// supertype core (this file), the item-series linking cluster
// (linking.go), and the unified read/response shape both groups feed into
// (enrich.go).
//
// Pure domain logic - no echo import anywhere in this package. server/items.go
// (package main) owns HTTP parsing/auth/encoding and calls into this
// package; that seam is what makes the functions here callable directly
// from a test, against a real Postgres, with no HTTP involved at all.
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

// ErrLastCycleEvent is returned when deleting a consumable/durable item's
// last real cycle-kind entry (consumed/replacement) is attempted - stock
// recalibration has nothing left to derive a range from otherwise.
var ErrLastCycleEvent = errors.New("can't delete an item's last real log entry - it's what the stock estimate is based on")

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
type Core struct {
	ID       uuid.UUID
	Name     string
	Category string
	Notes    sql.NullString
	Price    sql.NullFloat64
	SeriesID uuid.NullUUID
}

// RequireNotBankLinked rejects a mutation that only applies to a manually-
// tracked item.
func (c Core) RequireNotBankLinked() error {
	if c.SeriesID.Valid {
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
// Applies no bank-link guard - the item-series linking flow needs the raw
// link state itself as its guard condition (reject if already linked, or
// reject if not linked, depending which direction), not a blanket
// rejection, so guarding is left to callers that need one (see
// Core.RequireNotBankLinked, used directly by LoadOwnedCadence/
// LoadOwnedStock for the mutation paths that do want it automatically).
func LoadOwned(q Querier, userID, itemID uuid.UUID) (*Row, error) {
	var r Row
	err := q.QueryRow(
		`SELECT id, name, type, category, notes, price, series_id
		 FROM tracked_items WHERE id=$1 AND user_id=$2`,
		itemID, userID,
	).Scan(&r.ID, &r.Name, &r.Type, &r.Category, &r.Notes, &r.Price, &r.SeriesID)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &r, nil
}

// UpdateBasicFields updates the name/category/notes fields every item type
// shares, regardless of bank-link status - used directly for a bank-linked
// item's update (its cadence/price are derived live from the linked
// series, so there's nothing else to write) and, via each type's own
// fuller update, for a manually-tracked item's update too.
func UpdateBasicFields(q Querier, userID, itemID uuid.UUID, name, category string, notes sql.NullString) error {
	res, err := q.Exec(
		`UPDATE tracked_items SET name=$1, category=$2, notes=$3 WHERE id=$4 AND user_id=$5`,
		name, category, notes, itemID, userID,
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
