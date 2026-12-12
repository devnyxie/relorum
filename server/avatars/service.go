// Package avatars stores and serves profile pictures.
package avatars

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

// size is the stored square's side: sharp at the largest place it shows.
const size = 256

type Service struct {
	DB *sql.DB
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
}

type uploadResponse struct {
	UpdatedAt time.Time `json:"avatar_updated_at"`
}

// Upload - PUT /users/me/avatar, wrapped in requireAuth. Takes the picture
// under form field "file", keeps its centered square, replaces any earlier
// one.
func (s *Service) Upload(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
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
	png, err := images.Square(f, size)
	if err != nil {
		return c.JSON(400, "upload a PNG, JPEG or WebP picture")
	}
	var updatedAt time.Time
	if err := s.DB.QueryRow(
		`INSERT INTO user_avatars (user_id, png) VALUES ($1, $2)
		 ON CONFLICT (user_id) DO UPDATE SET png = EXCLUDED.png, updated_at = now()
		 RETURNING updated_at`,
		userID, png,
	).Scan(&updatedAt); err != nil {
		log.Println("Error storing avatar:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, uploadResponse{UpdatedAt: updatedAt})
}

// Delete - DELETE /users/me/avatar, wrapped in requireAuth.
func (s *Service) Delete(c *echo.Context) error {
	if _, err := s.DB.Exec(`DELETE FROM user_avatars WHERE user_id=$1`, auth.UserIDFromContext(c)); err != nil {
		log.Println("Error deleting avatar:", err)
		return c.JSON(500, "internal server error")
	}
	return c.NoContent(204)
}

// Serve - GET /users/:id/avatar, wrapped in requireAuth: everyone on the
// instance sees each other's pictures (the People list, shared views). The
// URL carries the upload time, so a response is cacheable for good.
func (s *Service) Serve(c *echo.Context) error {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid id")
	}
	var png []byte
	var updatedAt time.Time
	err = s.DB.QueryRow(`SELECT png, updated_at FROM user_avatars WHERE user_id=$1`, id).Scan(&png, &updatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return c.JSON(404, "no picture")
	}
	if err != nil {
		log.Println("Error loading avatar:", err)
		return c.JSON(500, "internal server error")
	}
	etag := `"` + strconv.FormatInt(updatedAt.UnixMicro(), 36) + `"`
	if c.Request().Header.Get("If-None-Match") == etag {
		return c.NoContent(304)
	}
	c.Response().Header().Set("Cache-Control", "private, max-age=31536000, immutable")
	c.Response().Header().Set("ETag", etag)
	return c.Blob(200, "image/png", png)
}
