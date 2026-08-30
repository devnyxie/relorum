package main

import (
	"database/sql"
	"fmt"
	"log"
	"time"

	"github.com/labstack/echo/v5"
)

// saveDebugResponse stashes the exact raw JSON Enable Banking sent for one
// call ("session", "transactions"), overwriting whatever was there before -
// a dev aid for inspecting a real response instead of guessing its shape,
// not an audit log. Best-effort: a failure here shouldn't break the real
// request that triggered it, so callers ignore this and only log.
func (a *App) saveDebugResponse(kind string, body []byte) {
	if len(body) == 0 {
		return
	}
	_, err := a.DB.Exec(
		`INSERT INTO bank_debug_responses (kind, body, created_at) VALUES ($1, $2, $3)
		 ON CONFLICT (kind) DO UPDATE SET body = $2, created_at = $3`,
		kind, body, time.Now().UTC(),
	)
	if err != nil {
		log.Println("Error saving debug response:", err)
	}
}

// GET /bank/debug/:kind - wrapped in requireAuth (see main.go). Downloads
// the last-captured raw response for "session" or "transactions".
func (a *App) getDebugResponse(c *echo.Context) error {
	kind := c.Param("kind")
	var body []byte
	err := a.DB.QueryRow("SELECT body FROM bank_debug_responses WHERE kind=$1", kind).Scan(&body)
	if err == sql.ErrNoRows {
		return c.JSON(404, "no captured response for this kind yet")
	}
	if err != nil {
		log.Println("Error loading debug response:", err)
		return c.JSON(500, "internal server error")
	}
	c.Response().Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="enable-banking-%s.json"`, kind))
	return c.Blob(200, "application/json", body)
}
