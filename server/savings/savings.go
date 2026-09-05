// Package savings is the savings-goals domain: a user can hold any number
// of named goals, each accruing independently. There's no separate
// "pillow" or "bank" type - a flat, always-reserved amount is just a goal
// whose target equals its own monthly step (it reaches that cap in month 1
// and holds there forever, see computeGoalReserve), and an uncapped goal is
// one with no target at all - a "pillow" type would have been a degenerate
// case of this same formula, not a genuinely different mechanic, so it was
// never modeled as one (see server/db/migrations/00006_savings_goals.sql).
package savings

import (
	"database/sql"
	"log"
	"strings"
	"time"

	"github.com/devnyxie/jinsei-loop/auth"
	"github.com/devnyxie/jinsei-loop/moneyfmt"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type Service struct {
	DB *sql.DB
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
}

type savingsGoal struct {
	ID                 uuid.UUID `json:"id"`
	Name               string    `json:"name"`
	Value              string    `json:"value"`
	Target             *string   `json:"target,omitempty"`
	Reserve            string    `json:"reserve"`
	ExtraContributions string    `json:"extraContributions"`
}

type savingsGoalRow struct {
	id        uuid.UUID
	name      string
	value     float64
	target    sql.NullFloat64
	startedAt sql.NullTime
	extra     float64
}

// computeGoalReserve is the one place the reserve formula lives:
//
//	reserve = value * monthsElapsed(startedAt) + extraContributions, clamped to target if set
//
// monthsElapsed counts calendar months (1st-of-month boundaries, in
// moneyfmt.WarsawLocation - see server/expenses' own month-boundary math
// for the same reasoning), and the month a goal starts in always counts
// as month 1 immediately - starting a plan mid-month reserves one step
// right away rather than requiring a 30-day wait before anything visibly
// happens. A goal with target == value reaches its cap in month 1 and
// holds there forever - a flat, always-reserved amount, same as the old
// "pillow" type used to behave.
func computeGoalReserve(value float64, target sql.NullFloat64, extra float64, startedAt sql.NullTime) float64 {
	monthsElapsed := 0
	if startedAt.Valid {
		now := time.Now().In(moneyfmt.WarsawLocation)
		started := startedAt.Time.In(moneyfmt.WarsawLocation)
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

func (s *Service) fetchGoalRows(userID uuid.UUID) ([]savingsGoalRow, error) {
	rows, err := s.DB.Query(
		`SELECT id, name, value, target, started_at, extra_contributions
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
		if err := rows.Scan(&r.id, &r.name, &r.value, &r.target, &r.startedAt, &r.extra); err != nil {
			continue
		}
		out = append(out, r)
	}
	return out, nil
}

func (s *Service) loadGoals(userID uuid.UUID) ([]savingsGoal, error) {
	rows, err := s.fetchGoalRows(userID)
	if err != nil {
		return nil, err
	}
	out := make([]savingsGoal, 0, len(rows))
	for _, r := range rows {
		g := savingsGoal{
			ID:                 r.id,
			Name:               r.name,
			Value:              moneyfmt.FormatAmount(r.value),
			Reserve:            moneyfmt.FormatAmount(computeGoalReserve(r.value, r.target, r.extra, r.startedAt)),
			ExtraContributions: moneyfmt.FormatAmount(r.extra),
		}
		if r.target.Valid {
			v := moneyfmt.FormatAmount(r.target.Float64)
			g.Target = &v
		}
		out = append(out, g)
	}
	return out, nil
}

// TotalSavingsReserve sums every goal's reserve - what
// server/expenses' getExpensesSummary subtracts from "safe to spend".
func (s *Service) TotalSavingsReserve(userID uuid.UUID) (float64, error) {
	rows, err := s.fetchGoalRows(userID)
	if err != nil {
		return 0, err
	}
	total := 0.0
	for _, r := range rows {
		total += computeGoalReserve(r.value, r.target, r.extra, r.startedAt)
	}
	return total, nil
}

// GetGoals - GET /users/me/savings-goals - wrapped in requireAuth (see main.go)
func (s *Service) GetGoals(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	goals, err := s.loadGoals(userID)
	if err != nil {
		log.Println("Error loading savings goals:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, goals)
}

type createGoalRequest struct {
	Name   string   `json:"name"`
	Value  float64  `json:"value"`
	Target *float64 `json:"target"`
}

// CreateGoal - POST /users/me/savings-goals - wrapped in requireAuth.
func (s *Service) CreateGoal(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	var req createGoalRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if req.Value < 0 {
		return c.JSON(400, "amount must be non-negative")
	}
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return c.JSON(400, "name is required")
	}
	if req.Target != nil && *req.Target < 0 {
		return c.JSON(400, "target must be non-negative")
	}

	id, err := uuid.NewRandom()
	if err != nil {
		return c.JSON(500, "failed to generate UUID")
	}
	var targetVal any
	if req.Target != nil {
		targetVal = *req.Target
	}
	if _, err := s.DB.Exec(
		`INSERT INTO savings_goals (id, user_id, name, value, target, started_at, extra_contributions, created_at)
		 VALUES ($1,$2,$3,$4,$5,$6,0,$7)`,
		id, userID, name, req.Value, targetVal, time.Now().UTC(), time.Now().UTC(),
	); err != nil {
		log.Println("Error creating savings goal:", err)
		return c.JSON(500, "internal server error")
	}
	goals, err := s.loadGoals(userID)
	if err != nil {
		log.Println("Error reloading savings goals:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, goals)
}

type updateGoalRequest struct {
	Name   string   `json:"name"`
	Value  float64  `json:"value"`
	Target *float64 `json:"target"`
}

// UpdateGoal - PATCH /users/me/savings-goals/:id - wrapped in requireAuth.
// Editing name/value/target never touches started_at/extra_contributions -
// progress carries over; only .../reset restarts a goal's schedule.
// Sending target as null clears it (uncaps the goal).
func (s *Service) UpdateGoal(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	goalID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid goal id")
	}
	var req updateGoalRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if req.Value < 0 {
		return c.JSON(400, "amount must be non-negative")
	}
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return c.JSON(400, "name is required")
	}
	if req.Target != nil && *req.Target < 0 {
		return c.JSON(400, "target must be non-negative")
	}

	var targetVal any
	if req.Target != nil {
		targetVal = *req.Target
	}
	res, err := s.DB.Exec(
		"UPDATE savings_goals SET name=$1, value=$2, target=$3 WHERE id=$4 AND user_id=$5",
		name, req.Value, targetVal, goalID, userID,
	)
	if err != nil {
		log.Println("Error updating savings goal:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "goal not found")
	}
	goals, err := s.loadGoals(userID)
	if err != nil {
		log.Println("Error reloading savings goals:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, goals)
}

// DeleteGoal - DELETE /users/me/savings-goals/:id - wrapped in requireAuth
func (s *Service) DeleteGoal(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	goalID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid goal id")
	}
	res, err := s.DB.Exec("DELETE FROM savings_goals WHERE id=$1 AND user_id=$2", goalID, userID)
	if err != nil {
		log.Println("Error deleting savings goal:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "goal not found")
	}
	goals, err := s.loadGoals(userID)
	if err != nil {
		log.Println("Error reloading savings goals:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, goals)
}

// ResetGoal - POST /users/me/savings-goals/:id/reset - wrapped in
// requireAuth. Restarts a goal's accrual from now and clears its
// contributions. Manual and explicit - a goal never resets itself.
func (s *Service) ResetGoal(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	goalID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid goal id")
	}
	res, err := s.DB.Exec(
		"UPDATE savings_goals SET started_at=now(), extra_contributions=0 WHERE id=$1 AND user_id=$2",
		goalID, userID,
	)
	if err != nil {
		log.Println("Error resetting savings goal:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "goal not found")
	}
	goals, err := s.loadGoals(userID)
	if err != nil {
		log.Println("Error reloading savings goals:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, goals)
}

type contributeGoalRequest struct {
	Amount float64 `json:"amount"`
}

// ContributeGoal - POST /users/me/savings-goals/:id/contribute - wrapped
// in requireAuth. A one-off manual top-up on top of a goal's schedule -
// adds permanently, any number of times. Doesn't touch value (the
// recurring pace) or started_at - it's an addition to the running total,
// not a change to the schedule itself.
func (s *Service) ContributeGoal(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	goalID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid goal id")
	}
	var req contributeGoalRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if req.Amount <= 0 {
		return c.JSON(400, "amount must be positive")
	}
	res, err := s.DB.Exec(
		"UPDATE savings_goals SET extra_contributions = extra_contributions + $1 WHERE id=$2 AND user_id=$3",
		req.Amount, goalID, userID,
	)
	if err != nil {
		log.Println("Error adding savings contribution:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "goal not found")
	}
	goals, err := s.loadGoals(userID)
	if err != nil {
		log.Println("Error reloading savings goals:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, goals)
}
