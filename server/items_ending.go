package main

import (
	"database/sql"
	"strings"
	"time"

	"github.com/devnyxie/relorum/items"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// endingRequest is what the user says about an item's end (see
// server/items/ending.go). Dates are YYYY-MM-DD; only endsOn is required.
type endingRequest struct {
	EndsOn      string `json:"endsOn"`
	ResumesOn   string `json:"resumesOn"`
	CancelledOn string `json:"cancelledOn"`
	PaidOff     bool   `json:"paidOff"`
	Notes       string `json:"notes"`
}

func optionalDate(s, field string) (*time.Time, string) {
	if s == "" {
		return nil, ""
	}
	t, err := time.Parse("2006-01-02", s)
	if err != nil {
		return nil, field + " must be YYYY-MM-DD"
	}
	return &t, ""
}

// parse checks the request on its own; whether it fits the item is
// items.End's to say.
func (r endingRequest) parse(today time.Time) (items.EndingInput, string) {
	var in items.EndingInput
	endsOn, err := time.Parse("2006-01-02", r.EndsOn)
	if err != nil {
		return in, "endsOn must be YYYY-MM-DD"
	}
	in.EndsOn = endsOn
	var problem string
	if in.ResumesOn, problem = optionalDate(r.ResumesOn, "resumesOn"); problem != "" {
		return in, problem
	}
	if in.CancelledOn, problem = optionalDate(r.CancelledOn, "cancelledOn"); problem != "" {
		return in, problem
	}
	if in.CancelledOn != nil && in.CancelledOn.After(today) {
		return in, "cancelledOn can't be in the future"
	}
	notes := strings.TrimSpace(r.Notes)
	if len([]rune(notes)) > 500 {
		return in, "notes can be at most 500 characters"
	}
	in.PaidOff = r.PaidOff
	in.Notes = sql.NullString{String: notes, Valid: notes != ""}
	return in, ""
}

func (a *App) endingHandler(c *echo.Context, apply func(q items.Querier, userID, itemID uuid.UUID, in items.EndingInput, today time.Time) error) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}
	var req endingRequest
	if err := decodeStrict(c, &req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	today := a.userToday(userID)
	in, problem := req.parse(today)
	if problem != "" {
		return c.JSON(400, problem)
	}
	return a.mutateItem(c, userID, itemID, func(q items.Querier) error {
		return apply(q, userID, itemID, in, today)
	})
}

// POST /items/:id/ending - wrapped in requireAuth. Sets when the item ends.
func (a *App) endItem(c *echo.Context) error {
	return a.endingHandler(c, items.End)
}

// PUT /items/:id/ending - wrapped in requireAuth. Changes the end in effect.
func (a *App) changeItemEnding(c *echo.Context) error {
	return a.endingHandler(c, items.ChangeEnding)
}

// DELETE /items/:id/ending - wrapped in requireAuth. Takes off an end set by
// mistake.
func (a *App) removeItemEnding(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}
	today := a.userToday(userID)
	return a.mutateItem(c, userID, itemID, func(q items.Querier) error {
		return items.RemoveEnding(q, userID, itemID, today)
	})
}

type resumeRequest struct {
	On string `json:"on"`
}

// POST /items/:id/resume - wrapped in requireAuth. The same item carries
// on, history included.
func (a *App) resumeItem(c *echo.Context) error {
	userID := userIDFromContext(c)
	itemID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid item id")
	}
	var req resumeRequest
	if err := decodeStrict(c, &req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	on, err := time.Parse("2006-01-02", req.On)
	if err != nil {
		return c.JSON(400, "on must be YYYY-MM-DD")
	}
	today := a.userToday(userID)
	if on.After(today) {
		return c.JSON(400, "on can't be in the future")
	}
	return a.mutateItem(c, userID, itemID, func(q items.Querier) error {
		return items.Resume(q, userID, itemID, on, today)
	})
}
