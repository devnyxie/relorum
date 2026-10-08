package user

import (
	"database/sql"
	"log"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// Location is the user's own time zone: month boundaries, "today" and goal
// schedule days all follow the person. Falls back to UTC if the stored zone
// can't be loaded.
func Location(db *sql.DB, userID uuid.UUID) *time.Location {
	var zone string
	if err := db.QueryRow(`SELECT timezone FROM users WHERE id=$1`, userID).Scan(&zone); err != nil {
		return time.UTC
	}
	loc, err := time.LoadLocation(zone)
	if err != nil {
		return time.UTC
	}
	return loc
}

// Today is the start of the user's current calendar day, as a UTC-midnight
// date - the "today" every schedule is computed against.
func Today(db *sql.DB, userID uuid.UUID) time.Time {
	now := time.Now().In(Location(db, userID))
	return time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
}

func validTimezone(name string) bool {
	if name == "" || name == "Local" {
		return false
	}
	_, err := time.LoadLocation(name)
	return err == nil
}

// applyRegionalDefaults sets the signup-time currency and time zone the
// browser reported; anything missing or unsupported keeps the column default.
func (s *Service) applyRegionalDefaults(userID uuid.UUID, currency, timezone string) error {
	if AllowedCurrencies[currency] {
		if _, err := s.DB.Exec(`UPDATE users SET currency=$1 WHERE id=$2`, currency, userID); err != nil {
			return err
		}
	}
	if validTimezone(timezone) {
		if _, err := s.DB.Exec(`UPDATE users SET timezone=$1 WHERE id=$2`, timezone, userID); err != nil {
			return err
		}
	}
	return nil
}

type updateTimezoneRequest struct {
	Timezone string `json:"timezone"`
}

// UpdateTimezone - PATCH /users/me/timezone - wrapped in requireAuth.
func (s *Service) UpdateTimezone(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	var req updateTimezoneRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if !validTimezone(req.Timezone) {
		return c.JSON(400, "unsupported time zone")
	}
	if _, err := s.DB.Exec(`UPDATE users SET timezone=$1 WHERE id=$2`, req.Timezone, userID); err != nil {
		log.Println("Error updating user time zone:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]string{"timezone": req.Timezone})
}
