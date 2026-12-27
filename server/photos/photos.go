// Package photos keeps the one picture a wish or a tracked item can have.
// Each kind has its own table, so a picture goes with its owner; the
// columns and the endpoints are the same.
package photos

import (
	"database/sql"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/devnyxie/relorum/images"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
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

// FromUpload reads the picture under form field "file". Its errors are
// meant for the user.
func FromUpload(c *echo.Context) (images.Photo, error) {
	c.Request().Body = http.MaxBytesReader(c.Response(), c.Request().Body, images.MaxUploadBytes)
	fileHeader, err := c.FormFile("file")
	if err != nil {
		return images.Photo{}, errors.New("a file is required (max 8MB)")
	}
	f, err := fileHeader.Open()
	if err != nil {
		return images.Photo{}, errors.New("couldn't read uploaded file")
	}
	defer f.Close()
	p, err := images.ProcessPhoto(f)
	if err != nil {
		return images.Photo{}, errors.New("upload a PNG, JPEG or WebP picture")
	}
	return p, nil
}

type execer interface {
	Exec(query string, args ...any) (sql.Result, error)
}

// Store keeps p as the owner's picture, replacing any earlier one. An owner
// that isn't the user's is left alone.
func (t Table) Store(db execer, userID, ownerID uuid.UUID, p images.Photo) error {
	_, err := db.Exec(
		`INSERT INTO `+t.name+` (`+t.ownerKey+`, width, height, tint, plain, full_jpeg, small_jpeg)
		 SELECT id, $3, $4, $5, $6, $7, $8 FROM `+t.owners+` WHERE id = $1 AND user_id = $2
		 ON CONFLICT (`+t.ownerKey+`) DO UPDATE SET width = EXCLUDED.width, height = EXCLUDED.height, tint = EXCLUDED.tint,
		   plain = EXCLUDED.plain, full_jpeg = EXCLUDED.full_jpeg, small_jpeg = EXCLUDED.small_jpeg, updated_at = now()`,
		ownerID, userID, p.Width, p.Height, p.Tint, p.Plain, p.Full, p.Small,
	)
	return err
}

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
