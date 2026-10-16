package customicons

import (
	"context"
	"database/sql"
	"log"
	"net/http"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// Service is customicons' DB-backed HTTP handlers, following the same
// Service-over-DB shape as server/merchants. Store may be nil (object
// storage not configured, e.g. MinIO env vars unset - see
// server/objectstore) - every handler below checks it first and returns
// 503, same pattern as server/bank's nil-EB-client guard.
type Service struct {
	DB    *sql.DB
	Store Store
}

func NewService(db *sql.DB, store Store) *Service {
	return &Service{DB: db, Store: store}
}

// objectKey derives the storage key deterministically from id - no
// separate object-key column needed, since output is always a re-encoded
// PNG (see resize.go).
func objectKey(id uuid.UUID) string {
	return id.String() + ".png"
}

type customIconResponse struct {
	ID        uuid.UUID `json:"id"`
	Width     int       `json:"width"`
	Height    int       `json:"height"`
	CreatedAt time.Time `json:"createdAt"`
}

// Upload - POST /custom-icons, wrapped in requireAuth. Decoupled from item
// creation/update on purpose (upload first, get an id back, then reference
// that id via PATCH /items/:id/icon) - same shape as trackPaymentSeries
// being separate from plain item creation.
func (s *Service) Upload(c *echo.Context) error {
	if s.Store == nil {
		return c.JSON(503, "custom icon uploads are not configured")
	}
	userID := auth.UserIDFromContext(c)

	c.Request().Body = http.MaxBytesReader(c.Response(), c.Request().Body, MaxUploadBytes)
	fileHeader, err := c.FormFile("file")
	if err != nil {
		return c.JSON(400, "a file is required")
	}
	if fileHeader.Size > MaxUploadBytes {
		return c.JSON(400, "file too large (max 8MB)")
	}
	f, err := fileHeader.Open()
	if err != nil {
		return c.JSON(400, "couldn't read uploaded file")
	}
	defer f.Close()

	pngBytes, width, height, err := DecodeAndResize(f)
	if err != nil {
		return c.JSON(400, "unsupported or invalid image file - upload a PNG, JPEG, or WebP")
	}

	id, err := uuid.NewRandom()
	if err != nil {
		return c.JSON(500, "internal server error")
	}
	ctx := c.Request().Context()
	if err := s.Store.Put(ctx, objectKey(id), pngBytes, "image/png"); err != nil {
		return c.JSON(500, "internal server error")
	}

	createdAt := time.Now().UTC()
	if _, err := s.DB.Exec(
		`INSERT INTO custom_icons (id, user_id, width, height, created_at) VALUES ($1,$2,$3,$4,$5)`,
		id, userID, width, height, createdAt,
	); err != nil {
		_ = s.Store.Delete(ctx, objectKey(id)) // best-effort: don't leave an orphaned object behind
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, customIconResponse{ID: id, Width: width, Height: height, CreatedAt: createdAt})
}

// List - GET /custom-icons, wrapped in requireAuth. Metadata only (no
// object-storage call) - the picker's "Your icons" grid fetches actual
// bytes per tile via ServeImage's <img src>, same as any other image
// gallery.
func (s *Service) List(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	rows, err := s.DB.Query(
		`SELECT id, width, height, created_at FROM custom_icons WHERE user_id=$1 ORDER BY created_at DESC`,
		userID,
	)
	if err != nil {
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()
	out := []customIconResponse{}
	for rows.Next() {
		var r customIconResponse
		if err := rows.Scan(&r.ID, &r.Width, &r.Height, &r.CreatedAt); err != nil {
			continue
		}
		out = append(out, r)
	}
	return c.JSON(200, out)
}

// ServeImage - GET /custom-icons/:id/image, wrapped in requireAuth. Auth
// is the session cookie (see server/auth) - a browser <img src> sends it
// automatically, no signed-URL/token-in-query-param scheme needed.
// Ownership-scoped (404, not 403, for a foreign id - doesn't confirm the
// id exists to an unauthorized caller). Content is immutable per id (never
// updated in place, only inserted/deleted), so this is safe to cache hard
// - Cache-Control is "private" (not "public"), since access is gated by an
// auth cookie, not a shared/CDN-cacheable public asset.
func (s *Service) ServeImage(c *echo.Context) error {
	if s.Store == nil {
		return c.JSON(503, "custom icon uploads are not configured")
	}
	userID := auth.UserIDFromContext(c)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid id")
	}

	etag := `"` + id.String() + `"`
	if c.Request().Header.Get("If-None-Match") == etag {
		return c.NoContent(304)
	}

	var exists bool
	if err := s.DB.QueryRow(
		`SELECT EXISTS(SELECT 1 FROM custom_icons WHERE id=$1 AND user_id=$2)`, id, userID,
	).Scan(&exists); err != nil {
		return c.JSON(500, "internal server error")
	}
	if !exists {
		return c.JSON(404, "not found")
	}

	obj, err := s.Store.Get(c.Request().Context(), objectKey(id))
	if err != nil {
		return c.JSON(500, "internal server error")
	}
	defer obj.Close()

	c.Response().Header().Set("Cache-Control", "private, max-age=31536000, immutable")
	c.Response().Header().Set("ETag", etag)
	return c.Stream(200, "image/png", obj)
}

// Delete - DELETE /custom-icons/:id, wrapped in requireAuth. Any
// tracked_items row still referencing this icon falls back to its
// auto-derived icon via ON DELETE SET NULL on custom_icon_id - the same
// precedent as binding_merchant_id (00012), no app-level
// block-while-in-use guard needed at this app's scale.
func (s *Service) Delete(c *echo.Context) error {
	if s.Store == nil {
		return c.JSON(503, "custom icon uploads are not configured")
	}
	userID := auth.UserIDFromContext(c)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid id")
	}

	res, err := s.DB.Exec(`DELETE FROM custom_icons WHERE id=$1 AND user_id=$2`, id, userID)
	if err != nil {
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "not found")
	}
	if err := s.Store.Delete(c.Request().Context(), objectKey(id)); err != nil {
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]string{"status": "deleted"})
}

// IDsForUser lists the user's icons - read before their account is deleted
// (the rows cascade away) so DeleteObjects can clear storage after.
func (s *Service) IDsForUser(userID uuid.UUID) ([]uuid.UUID, error) {
	rows, err := s.DB.Query(`SELECT id FROM custom_icons WHERE user_id=$1`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

// DeleteObjects removes stored images whose rows are already gone.
// Best-effort: an orphaned object is harmless, a failed delete isn't fatal.
func (s *Service) DeleteObjects(ctx context.Context, ids []uuid.UUID) {
	if s.Store == nil {
		return
	}
	for _, id := range ids {
		if err := s.Store.Delete(ctx, objectKey(id)); err != nil {
			log.Println("Error deleting custom icon object:", err)
		}
	}
}
