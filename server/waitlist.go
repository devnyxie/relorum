package main

import (
	"database/sql"
	"encoding/json"
	"log"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
	_ "modernc.org/sqlite"
)

// Small, separate persistent store for waitlist signups — deliberately not
// the main Postgres DB (that's for `users`, an unrelated concern). SQLite
// keeps this to a single file with no extra service to run.

const defaultWaitlistDBPath = "data/waitlist.db"

func waitlistDBPath() string {
	if p := os.Getenv("WAITLIST_DB_PATH"); p != "" {
		return p
	}
	return defaultWaitlistDBPath
}

func openWaitlistDB() (*sql.DB, error) {
	path := waitlistDBPath()
	if dir := filepath.Dir(path); dir != "." {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return nil, err
		}
	}

	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}

	if _, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS waitlist_emails (
			id TEXT PRIMARY KEY,
			email TEXT NOT NULL UNIQUE,
			created_at DATETIME NOT NULL
		);
	`); err != nil {
		db.Close()
		return nil, err
	}

	return db, nil
}

type WaitlistRequest struct {
	Email string `json:"email"`
}

func (a *App) createWaitlistEntry(c *echo.Context) error {
	var req WaitlistRequest
	body := c.Request().Body
	defer body.Close()
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}

	email := strings.ToLower(strings.TrimSpace(req.Email))
	if email == "" || !strings.Contains(email, "@") {
		return c.JSON(400, "a valid email is required")
	}

	id, err := uuid.NewRandom()
	if err != nil {
		return c.JSON(500, "failed to generate UUID")
	}

	_, err = a.WaitlistDB.Exec(
		"INSERT INTO waitlist_emails (id, email, created_at) VALUES (?, ?, ?)",
		id.String(), email, time.Now().UTC(),
	)
	if err != nil {
		// Already signed up isn't an error from the form's point of view.
		if strings.Contains(err.Error(), "UNIQUE constraint failed") {
			return c.JSON(200, map[string]string{"status": "already on the list"})
		}
		log.Println("Error creating waitlist entry:", err)
		return c.JSON(500, "internal server error")
	}

	return c.JSON(200, map[string]string{"status": "added"})
}
