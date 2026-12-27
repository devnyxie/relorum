package photos

import (
	"database/sql"
	"errors"
	"log"
	"time"

	"github.com/devnyxie/relorum/auth"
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
	p, err := FromUpload(c)
	if err != nil {
		return c.JSON(400, err.Error())
	}
	if err := h.Table.Store(h.DB, userID, ownerID, p); err != nil {
		log.Println("Error storing photo:", h.Table.name, err)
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
