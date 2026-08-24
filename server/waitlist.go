package main

import (
	"encoding/json"
	"errors"
	"log"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/labstack/echo/v5"
)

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

	_, err = a.DB.Exec(
		"INSERT INTO waitlist_emails (id, email, created_at) VALUES ($1, $2, $3)",
		id, email, time.Now().UTC(),
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			// Already signed up isn't an error from the form's point of view.
			return c.JSON(200, map[string]string{"status": "already on the list"})
		}
		log.Println("Error creating waitlist entry:", err)
		return c.JSON(500, "internal server error")
	}

	return c.JSON(200, map[string]string{"status": "added"})
}
