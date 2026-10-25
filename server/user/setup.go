package user

import (
	"database/sql"
	"log"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// completeSetup marks the setup wizard done. Finishing and skipping are the
// same fact; the first one wins so the timestamp records when it happened.
func completeSetup(db *sql.DB, userID uuid.UUID) (time.Time, error) {
	var at time.Time
	err := db.QueryRow(
		`UPDATE users SET setup_completed_at = COALESCE(setup_completed_at, now()) WHERE id=$1 RETURNING setup_completed_at`,
		userID,
	).Scan(&at)
	return at, err
}

// CompleteSetup - POST /users/me/setup/complete - wrapped in requireAuth.
func (s *Service) CompleteSetup(c *echo.Context) error {
	at, err := completeSetup(s.DB, auth.UserIDFromContext(c))
	if err != nil {
		log.Println("Error completing setup:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]time.Time{"setup_completed_at": at})
}
