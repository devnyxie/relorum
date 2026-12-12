package customicons

import (
	"database/sql"
	"errors"
	"github.com/devnyxie/relorum/images"
	"log"
	"net/http"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type Service struct {
	DB *sql.DB
}

// maxIconDim caps a stored icon's longer side.
const maxIconDim = 256

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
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
	userID := auth.UserIDFromContext(c)

	c.Request().Body = http.MaxBytesReader(c.Response(), c.Request().Body, images.MaxUploadBytes)
	fileHeader, err := c.FormFile("file")
	if err != nil {
		return c.JSON(400, "a file is required")
	}
	if fileHeader.Size > images.MaxUploadBytes {
		return c.JSON(400, "file too large (max 8MB)")
	}
	f, err := fileHeader.Open()
	if err != nil {
		return c.JSON(400, "couldn't read uploaded file")
	}
	defer f.Close()

	// Contain, not cover: ItemIcon shows it object-contain in its own chip.
	pngBytes, width, height, err := images.Fit(f, maxIconDim)
	if err != nil {
		return c.JSON(400, "unsupported or invalid image file - upload a PNG, JPEG, or WebP")
	}

	id, err := uuid.NewRandom()
	if err != nil {
		return c.JSON(500, "internal server error")
	}
	createdAt := time.Now().UTC()
	if _, err := s.DB.Exec(
		`INSERT INTO custom_icons (id, user_id, width, height, png, created_at) VALUES ($1,$2,$3,$4,$5,$6)`,
		id, userID, width, height, pngBytes, createdAt,
	); err != nil {
		log.Println("Error storing custom icon:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, customIconResponse{ID: id, Width: width, Height: height, CreatedAt: createdAt})
}

// List - GET /custom-icons, wrapped in requireAuth. Metadata only - the
// picker's grid fetches each image via ServeImage's <img src>.
func (s *Service) List(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	rows, err := s.DB.Query(
		`SELECT id, width, height, created_at FROM custom_icons WHERE user_id=$1 AND png IS NOT NULL ORDER BY created_at DESC`,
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
	userID := auth.UserIDFromContext(c)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid id")
	}

	etag := `"` + id.String() + `"`
	if c.Request().Header.Get("If-None-Match") == etag {
		return c.NoContent(304)
	}

	var png []byte
	err = s.DB.QueryRow(`SELECT png FROM custom_icons WHERE id=$1 AND user_id=$2 AND png IS NOT NULL`, id, userID).Scan(&png)
	if errors.Is(err, sql.ErrNoRows) {
		return c.JSON(404, "not found")
	}
	if err != nil {
		return c.JSON(500, "internal server error")
	}

	c.Response().Header().Set("Cache-Control", "private, max-age=31536000, immutable")
	c.Response().Header().Set("ETag", etag)
	return c.Blob(200, "image/png", png)
}

// Delete - DELETE /custom-icons/:id, wrapped in requireAuth. Any
// tracked_items row still referencing this icon falls back to its
// auto-derived icon via ON DELETE SET NULL on custom_icon_id - the same
// precedent as binding_merchant_id (00012), no app-level
// block-while-in-use guard needed at this app's scale.
func (s *Service) Delete(c *echo.Context) error {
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
	return c.JSON(200, map[string]string{"status": "deleted"})
}
