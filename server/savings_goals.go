package main

import (
	"database/sql"
	"errors"
	"log"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/labstack/echo/v5"
)

// A user can hold at most one "pillow" (a flat, always-reserved floor -
// untitled, singular, enforced by a partial unique index in
// 00017_savings_goals.sql) plus any number of named "goal" rows, each
// accruing independently. There's no separate "bank" type - an uncapped
// goal (Target == nil) is exactly the old "bank" mode, just with a name.

type savingsGoal struct {
	ID                 uuid.UUID `json:"id"`
	Type               string    `json:"type"` // "pillow" | "goal"
	Name               *string   `json:"name,omitempty"`
	Value              string    `json:"value"`
	Target             *string   `json:"target,omitempty"`
	Reserve            string    `json:"reserve"`
	ExtraContributions string    `json:"extraContributions"`
}

type savingsGoalRow struct {
	id        uuid.UUID
	goalType  string
	name      sql.NullString
	value     float64
	target    sql.NullFloat64
	startedAt sql.NullTime
	extra     float64
}

// computeGoalReserve is the one place the reserve formula lives:
//
//	pillow: reserve = value (flat, never grows)
//	goal:   reserve = value * monthsElapsed(startedAt) + extraContributions, clamped to target if set
//
// monthsElapsed counts calendar months (1st-of-month boundaries, in
// warsawLocation - see server/expenses.go's own month-boundary math for
// the same reasoning), and the month a goal starts in always counts as
// month 1 immediately - starting a plan mid-month reserves one step right
// away rather than requiring a 30-day wait before anything visibly
// happens.
func computeGoalReserve(goalType string, value float64, target sql.NullFloat64, extra float64, startedAt sql.NullTime) float64 {
	if goalType == "pillow" {
		return value
	}
	monthsElapsed := 0
	if startedAt.Valid {
		now := time.Now().In(warsawLocation)
		started := startedAt.Time.In(warsawLocation)
		months := (now.Year()-started.Year())*12 + int(now.Month()) - int(started.Month()) + 1
		if months < 1 {
			months = 1
		}
		monthsElapsed = months
	}
	reserve := value*float64(monthsElapsed) + extra
	if reserve < 0 {
		reserve = 0
	}
	if target.Valid && reserve > target.Float64 {
		reserve = target.Float64
	}
	return reserve
}

func (a *App) fetchSavingsGoalRows(userID uuid.UUID) ([]savingsGoalRow, error) {
	rows, err := a.DB.Query(
		`SELECT id, type, name, value, target, started_at, extra_contributions
		 FROM savings_goals WHERE user_id=$1 ORDER BY created_at ASC`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []savingsGoalRow
	for rows.Next() {
		var r savingsGoalRow
		if err := rows.Scan(&r.id, &r.goalType, &r.name, &r.value, &r.target, &r.startedAt, &r.extra); err != nil {
			continue
		}
		out = append(out, r)
	}
	return out, nil
}

func (a *App) loadSavingsGoals(userID uuid.UUID) ([]savingsGoal, error) {
	rows, err := a.fetchSavingsGoalRows(userID)
	if err != nil {
		return nil, err
	}
	out := make([]savingsGoal, 0, len(rows))
	for _, r := range rows {
		g := savingsGoal{
			ID:                 r.id,
			Type:               r.goalType,
			Value:              formatAmount(r.value),
			Reserve:            formatAmount(computeGoalReserve(r.goalType, r.value, r.target, r.extra, r.startedAt)),
			ExtraContributions: formatAmount(r.extra),
		}
		if r.name.Valid {
			g.Name = &r.name.String
		}
		if r.target.Valid {
			s := formatAmount(r.target.Float64)
			g.Target = &s
		}
		out = append(out, g)
	}
	return out, nil
}

// totalSavingsReserve sums every goal's reserve - what
// server/expenses.go's getExpensesSummary subtracts from "safe to spend".
func (a *App) totalSavingsReserve(userID uuid.UUID) (float64, error) {
	rows, err := a.fetchSavingsGoalRows(userID)
	if err != nil {
		return 0, err
	}
	total := 0.0
	for _, r := range rows {
		total += computeGoalReserve(r.goalType, r.value, r.target, r.extra, r.startedAt)
	}
	return total, nil
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

// GET /users/me/savings-goals - wrapped in requireAuth (see main.go)
func (a *App) getSavingsGoals(c *echo.Context) error {
	userID := userIDFromContext(c)
	goals, err := a.loadSavingsGoals(userID)
	if err != nil {
		log.Println("Error loading savings goals:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, goals)
}

type createSavingsGoalRequest struct {
	Type   string   `json:"type"`
	Name   string   `json:"name"`
	Value  float64  `json:"value"`
	Target *float64 `json:"target"`
}

// POST /users/me/savings-goals - wrapped in requireAuth. Creating a second
// pillow is rejected with 409 (see the partial unique index in
// 00017_savings_goals.sql) rather than silently allowed and then
// confusingly indistinguishable in the UI.
func (a *App) createSavingsGoal(c *echo.Context) error {
	userID := userIDFromContext(c)
	var req createSavingsGoalRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if req.Type != "pillow" && req.Type != "goal" {
		return c.JSON(400, "type must be pillow or goal")
	}
	if req.Value < 0 {
		return c.JSON(400, "amount must be non-negative")
	}
	name := strings.TrimSpace(req.Name)
	if req.Type == "goal" && name == "" {
		return c.JSON(400, "name is required for a goal")
	}
	if req.Target != nil && *req.Target < 0 {
		return c.JSON(400, "target must be non-negative")
	}

	id, err := uuid.NewRandom()
	if err != nil {
		return c.JSON(500, "failed to generate UUID")
	}
	var nameVal, targetVal, startedAt any
	if req.Type == "goal" {
		nameVal = name
		startedAt = time.Now().UTC()
		if req.Target != nil {
			targetVal = *req.Target
		}
	}
	_, err = a.DB.Exec(
		`INSERT INTO savings_goals (id, user_id, type, name, value, target, started_at, extra_contributions, created_at)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8)`,
		id, userID, req.Type, nameVal, req.Value, targetVal, startedAt, time.Now().UTC(),
	)
	if err != nil {
		if isUniqueViolation(err) {
			return c.JSON(409, "you already have a pillow - edit it instead of adding another")
		}
		log.Println("Error creating savings goal:", err)
		return c.JSON(500, "internal server error")
	}
	goals, err := a.loadSavingsGoals(userID)
	if err != nil {
		log.Println("Error reloading savings goals:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, goals)
}

type updateSavingsGoalRequest struct {
	Name   string   `json:"name"`
	Value  float64  `json:"value"`
	Target *float64 `json:"target"`
}

// PATCH /users/me/savings-goals/:id - wrapped in requireAuth. Editing
// name/value/target never touches started_at/extra_contributions -
// progress carries over; only POST .../reset restarts a goal's schedule.
// Sending target as null clears it (uncaps the goal).
func (a *App) updateSavingsGoal(c *echo.Context) error {
	userID := userIDFromContext(c)
	goalID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid goal id")
	}
	var req updateSavingsGoalRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if req.Value < 0 {
		return c.JSON(400, "amount must be non-negative")
	}
	if req.Target != nil && *req.Target < 0 {
		return c.JSON(400, "target must be non-negative")
	}

	var goalType string
	if err := a.DB.QueryRow(
		"SELECT type FROM savings_goals WHERE id=$1 AND user_id=$2", goalID, userID,
	).Scan(&goalType); err != nil {
		if err == sql.ErrNoRows {
			return c.JSON(404, "goal not found")
		}
		log.Println("Error loading savings goal:", err)
		return c.JSON(500, "internal server error")
	}

	var nameVal, targetVal any
	if goalType == "goal" {
		name := strings.TrimSpace(req.Name)
		if name == "" {
			return c.JSON(400, "name is required for a goal")
		}
		nameVal = name
		if req.Target != nil {
			targetVal = *req.Target
		}
	}
	if _, err := a.DB.Exec(
		"UPDATE savings_goals SET name=$1, value=$2, target=$3 WHERE id=$4 AND user_id=$5",
		nameVal, req.Value, targetVal, goalID, userID,
	); err != nil {
		log.Println("Error updating savings goal:", err)
		return c.JSON(500, "internal server error")
	}
	goals, err := a.loadSavingsGoals(userID)
	if err != nil {
		log.Println("Error reloading savings goals:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, goals)
}

// DELETE /users/me/savings-goals/:id - wrapped in requireAuth
func (a *App) deleteSavingsGoal(c *echo.Context) error {
	userID := userIDFromContext(c)
	goalID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid goal id")
	}
	res, err := a.DB.Exec("DELETE FROM savings_goals WHERE id=$1 AND user_id=$2", goalID, userID)
	if err != nil {
		log.Println("Error deleting savings goal:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "goal not found")
	}
	goals, err := a.loadSavingsGoals(userID)
	if err != nil {
		log.Println("Error reloading savings goals:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, goals)
}

// POST /users/me/savings-goals/:id/reset - wrapped in requireAuth.
// Restarts a "goal"'s accrual from now and clears its contributions - a
// "pillow" has nothing to reset (flat, not accruing), 400s if attempted.
func (a *App) resetSavingsGoal(c *echo.Context) error {
	userID := userIDFromContext(c)
	goalID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid goal id")
	}
	var goalType string
	if err := a.DB.QueryRow(
		"SELECT type FROM savings_goals WHERE id=$1 AND user_id=$2", goalID, userID,
	).Scan(&goalType); err != nil {
		if err == sql.ErrNoRows {
			return c.JSON(404, "goal not found")
		}
		log.Println("Error loading savings goal for reset:", err)
		return c.JSON(500, "internal server error")
	}
	if goalType != "goal" {
		return c.JSON(400, "only a goal can be reset")
	}
	if _, err := a.DB.Exec(
		"UPDATE savings_goals SET started_at=now(), extra_contributions=0 WHERE id=$1", goalID,
	); err != nil {
		log.Println("Error resetting savings goal:", err)
		return c.JSON(500, "internal server error")
	}
	goals, err := a.loadSavingsGoals(userID)
	if err != nil {
		log.Println("Error reloading savings goals:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, goals)
}

type contributeSavingsGoalRequest struct {
	Amount float64 `json:"amount"`
}

// POST /users/me/savings-goals/:id/contribute - wrapped in requireAuth. A
// one-off manual top-up on top of a goal's schedule - adds permanently,
// any number of times. Doesn't touch value (the recurring pace) or
// started_at - it's an addition to the running total, not a change to the
// schedule itself. Not available for "pillow" (flat, nothing to add to).
func (a *App) contributeSavingsGoal(c *echo.Context) error {
	userID := userIDFromContext(c)
	goalID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid goal id")
	}
	var req contributeSavingsGoalRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if req.Amount <= 0 {
		return c.JSON(400, "amount must be positive")
	}
	var goalType string
	if err := a.DB.QueryRow(
		"SELECT type FROM savings_goals WHERE id=$1 AND user_id=$2", goalID, userID,
	).Scan(&goalType); err != nil {
		if err == sql.ErrNoRows {
			return c.JSON(404, "goal not found")
		}
		log.Println("Error loading savings goal for contribution:", err)
		return c.JSON(500, "internal server error")
	}
	if goalType != "goal" {
		return c.JSON(400, "only a goal accepts contributions")
	}
	if _, err := a.DB.Exec(
		"UPDATE savings_goals SET extra_contributions = extra_contributions + $1 WHERE id=$2",
		req.Amount, goalID,
	); err != nil {
		log.Println("Error adding savings contribution:", err)
		return c.JSON(500, "internal server error")
	}
	goals, err := a.loadSavingsGoals(userID)
	if err != nil {
		log.Println("Error reloading savings goals:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, goals)
}
