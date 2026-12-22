package photos

import (
	"database/sql"
	"errors"
	"log"
	"net/http"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/images"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// Handlers are one table's endpoints, all wrapped in requireAuth, with the
// owner's id as :id.
type Handlers struct {
	DB    *sql.DB
	Table Table
	// Respond answers with the owner as it is now, or 404 if it isn't the user's.
	Respond func(c *echo.Context, userID, ownerID uuid.UUID) error
}

// Set - PUT .../:id/photo. Takes the picture under form field "file" and
// replaces any earlier one.
func (h Handlers) Set(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	ownerID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid id")
	}
	c.Request().Body = http.MaxBytesReader(c.Response(), c.Request().Body, images.MaxUploadBytes)
	fileHeader, err := c.FormFile("file")
	if err != nil {
		return c.JSON(400, "a file is required (max 8MB)")
	}
	f, err := fileHeader.Open()
	if err != nil {
		return c.JSON(400, "couldn't read uploaded file")
	}
	defer f.Close()
	p, err := images.ProcessPhoto(f)
	if err != nil {
		return c.JSON(400, "upload a PNG, JPEG or WebP picture")
	}
	t := h.Table
	if _, err := h.DB.Exec(
		`INSERT INTO `+t.name+` (`+t.ownerKey+`, width, height, tint, plain, full_jpeg, small_jpeg)
		 SELECT id, $3, $4, $5, $6, $7, $8 FROM `+t.owners+` WHERE id = $1 AND user_id = $2
		 ON CONFLICT (`+t.ownerKey+`) DO UPDATE SET width = EXCLUDED.width, height = EXCLUDED.height, tint = EXCLUDED.tint,
		   plain = EXCLUDED.plain, full_jpeg = EXCLUDED.full_jpeg, small_jpeg = EXCLUDED.small_jpeg, updated_at = now()`,
		ownerID, userID, p.Width, p.Height, p.Tint, p.Plain, p.Full, p.Small,
	); err != nil {
		log.Println("Error storing photo:", t.name, err)
		return c.JSON(500, "internal server error")
	}
	return h.Respond(c, userID, ownerID)
}

// Delete - DELETE .../:id/photo.
func (h Handlers) Delete(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	ownerID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid id")
	}
	t := h.Table
	if _, err := h.DB.Exec(
		`DELETE FROM `+t.name+` ph USING `+t.owners+` o WHERE ph.`+t.ownerKey+` = o.id AND o.id = $1 AND o.user_id = $2`,
		ownerID, userID,
	); err != nil {
		log.Println("Error deleting photo:", t.name, err)
		return c.JSON(500, "internal server error")
	}
	return h.Respond(c, userID, ownerID)
}

// Serve - GET .../:id/photo/:size (full or small). The URL carries the
// photo's version.
func (h Handlers) Serve(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	ownerID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid id")
	}
	column := map[string]string{"full": "ph.full_jpeg", "small": "ph.small_jpeg"}[c.Param("size")]
	if column == "" {
		return c.JSON(400, "size is full or small")
	}
	t := h.Table
	var data []byte
	var updatedAt time.Time
	err = h.DB.QueryRow(
		`SELECT `+column+`, ph.updated_at FROM `+t.name+` ph JOIN `+t.owners+` o ON o.id = ph.`+t.ownerKey+` WHERE o.id = $1 AND o.user_id = $2`,
		ownerID, userID,
	).Scan(&data, &updatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return c.JSON(404, "no photo")
	}
	if err != nil {
		log.Println("Error loading photo:", t.name, err)
		return c.JSON(500, "internal server error")
	}
	etag := `"` + version(updatedAt) + `"`
	if c.Request().Header.Get("If-None-Match") == etag {
		return c.NoContent(304)
	}
	c.Response().Header().Set("Cache-Control", "private, max-age=31536000, immutable")
	c.Response().Header().Set("ETag", etag)
	return c.Blob(200, "image/jpeg", data)
}
