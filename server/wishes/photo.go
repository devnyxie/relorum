package wishes

import (
	"database/sql"
	"errors"
	"log"
	"net/http"
	"strconv"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/images"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// photoMeta is what a wish says about its picture. Version changes with
// every upload, so the picture's URL can be cached for good.
type photoMeta struct {
	Width   int    `json:"width"`
	Height  int    `json:"height"`
	Tint    string `json:"tint"`
	Plain   bool   `json:"plain"`
	Version string `json:"version"`
}

func photoVersion(updatedAt time.Time) string {
	return strconv.FormatInt(updatedAt.UnixMicro(), 36)
}

// SetPhoto - PUT /users/me/wishes/:id/photo - wrapped in requireAuth.
// Takes the picture under form field "file" and replaces any earlier one.
func (s *Service) SetPhoto(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	wishID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid wish id")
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
	res, err := s.DB.Exec(
		`INSERT INTO wish_photos (wish_id, width, height, tint, plain, full_jpeg, small_jpeg)
		 SELECT id, $3, $4, $5, $6, $7, $8 FROM wishes WHERE id = $1 AND user_id = $2
		 ON CONFLICT (wish_id) DO UPDATE SET width = EXCLUDED.width, height = EXCLUDED.height, tint = EXCLUDED.tint,
		   plain = EXCLUDED.plain, full_jpeg = EXCLUDED.full_jpeg, small_jpeg = EXCLUDED.small_jpeg, updated_at = now()`,
		wishID, userID, p.Width, p.Height, p.Tint, p.Plain, p.Full, p.Small,
	)
	if err != nil {
		log.Println("Error storing wish photo:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, errNotFound.Error())
	}
	return s.respond(c, userID, wishID)
}

// DeletePhoto - DELETE /users/me/wishes/:id/photo - wrapped in requireAuth.
func (s *Service) DeletePhoto(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	wishID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid wish id")
	}
	if _, err := s.DB.Exec(
		`DELETE FROM wish_photos p USING wishes w WHERE p.wish_id = w.id AND w.id = $1 AND w.user_id = $2`,
		wishID, userID,
	); err != nil {
		log.Println("Error deleting wish photo:", err)
		return c.JSON(500, "internal server error")
	}
	return s.respond(c, userID, wishID)
}

// ServePhoto - GET /users/me/wishes/:id/photo/:size (full or small) -
// wrapped in requireAuth. The URL carries the photo's version.
func (s *Service) ServePhoto(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	wishID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid wish id")
	}
	column := map[string]string{"full": "p.full_jpeg", "small": "p.small_jpeg"}[c.Param("size")]
	if column == "" {
		return c.JSON(400, "size is full or small")
	}
	var data []byte
	var updatedAt time.Time
	err = s.DB.QueryRow(
		`SELECT `+column+`, p.updated_at FROM wish_photos p JOIN wishes w ON w.id = p.wish_id WHERE w.id = $1 AND w.user_id = $2`,
		wishID, userID,
	).Scan(&data, &updatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return c.JSON(404, "no photo")
	}
	if err != nil {
		log.Println("Error loading wish photo:", err)
		return c.JSON(500, "internal server error")
	}
	etag := `"` + photoVersion(updatedAt) + `"`
	if c.Request().Header.Get("If-None-Match") == etag {
		return c.NoContent(304)
	}
	c.Response().Header().Set("Cache-Control", "private, max-age=31536000, immutable")
	c.Response().Header().Set("ETag", etag)
	return c.Blob(200, "image/jpeg", data)
}
