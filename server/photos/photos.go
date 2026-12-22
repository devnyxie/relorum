// Package photos keeps the one picture a wish or a tracked item can have.
// Each kind has its own table, so a picture goes with its owner; the
// columns and the endpoints are the same.
package photos

import (
	"database/sql"
	"strconv"
	"time"
)

// Table is where one kind of owner keeps its pictures.
type Table struct {
	name     string
	ownerKey string // column in name
	owners   string // table with id and user_id
}

var (
	Wishes = Table{name: "wish_photos", ownerKey: "wish_id", owners: "wishes"}
	Items  = Table{name: "item_photos", ownerKey: "item_id", owners: "tracked_items"}
)

// Meta is what an owner says about its picture. Version changes with every
// upload, so the picture's URL can be cached for good.
type Meta struct {
	Width   int    `json:"width"`
	Height  int    `json:"height"`
	Tint    string `json:"tint"`
	Plain   bool   `json:"plain"`
	Version string `json:"version"`
}

// Columns are what Row scans, from a photo table left-joined as ph.
const Columns = `ph.width, ph.height, ph.tint, ph.plain, ph.updated_at`

type Row struct {
	width, height sql.NullInt64
	tint          sql.NullString
	plain         sql.NullBool
	updatedAt     sql.NullTime
}

func (r *Row) Dest() []any {
	return []any{&r.width, &r.height, &r.tint, &r.plain, &r.updatedAt}
}

// Meta is nil when there's no picture.
func (r *Row) Meta() *Meta {
	if !r.updatedAt.Valid {
		return nil
	}
	return &Meta{
		Width: int(r.width.Int64), Height: int(r.height.Int64), Tint: r.tint.String, Plain: r.plain.Bool,
		Version: version(r.updatedAt.Time),
	}
}

func version(updatedAt time.Time) string {
	return strconv.FormatInt(updatedAt.UnixMicro(), 36)
}
