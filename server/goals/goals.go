// Package goals is the goals domain: a user can hold any number of named
// goals (an iPhone, an apartment down payment, a car), each with its own
// contribution ledger. Unlike the savings_goals table this replaces,
// nothing here is a cached/mutable running total - current progress is
// always derived by summing goal_contributions, the same convention
// server/items uses for stock counts (see server/items/stock.go's
// CurrentStockCount). A goal's recurring auto-save schedule (goal_schedules)
// is lazily materialized into real ledger rows by materializeDueSchedules,
// run at the top of every GetGoals call - there's no job runner anywhere
// in this codebase, so "has this month's contribution happened yet" is
// checked on read, the same way item_cadence_schedules.predicted_next is a
// live prediction rather than a cron-driven one.
package goals

import (
	"database/sql"
	"errors"
	"log"
	"strings"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/balance"
	"github.com/devnyxie/relorum/iconkey"
	"github.com/devnyxie/relorum/moneyfmt"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type Service struct {
	DB *sql.DB
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
}

// ErrIconConflict/ErrInvalidIconKey/ErrCustomIconNotFound mirror
// server/items' own icon-override errors (see server/items/core.go,
// server/items/icon.go) - the same choice (a catalog key, xor a custom
// upload, xor neither for the default), the same failure modes, just a
// second domain making it instead of items being special-cased to allow
// it.
var (
	ErrIconConflict       = errors.New("a goal can have at most one icon override at a time")
	ErrInvalidIconKey     = errors.New("invalid icon key")
	ErrCustomIconNotFound = errors.New("custom icon not found")
)

type contribution struct {
	ID         uuid.UUID `json:"id"`
	Amount     string    `json:"amount"`
	OccurredAt string    `json:"occurredAt"`
	Source     string    `json:"source"`
}

type schedule struct {
	// Amount is a concrete, ready-to-display number whenever there's one
	// to show - for "auto" it's resolveScheduleAmount's live suggested
	// pace, not a stored column value, so the frontend never has to
	// duplicate that formula itself. Omitted (not "") when "auto" has
	// nothing to derive it from yet (no target/date) - see loadGoals.
	Amount     *string `json:"amount,omitempty"`
	Mode       string  `json:"mode"`
	DayOfMonth int     `json:"dayOfMonth"`
	Active     bool    `json:"active"`
}

type nextContribution struct {
	Date   string `json:"date"`
	Amount string `json:"amount"`
}

type goalResponse struct {
	ID                   uuid.UUID         `json:"id"`
	Name                 string            `json:"name"`
	IconKey              *string           `json:"iconKey,omitempty"`
	CustomIconID         *uuid.UUID        `json:"customIconId,omitempty"`
	Target               *string           `json:"target,omitempty"`
	TargetDate           *string           `json:"targetDate,omitempty"`
	Progress             string            `json:"progress"`
	SuggestedMonthlyPace *string           `json:"suggestedMonthlyPace,omitempty"`
	Schedule             *schedule         `json:"schedule,omitempty"`
	NextContribution     *nextContribution `json:"nextContribution,omitempty"`
	Completed            bool              `json:"completed"`
	Contributions        []contribution    `json:"contributions"`
}

type goalRow struct {
	id             uuid.UUID
	name           string
	iconKey        sql.NullString
	customIconID   uuid.NullUUID
	target         sql.NullFloat64
	targetDate     sql.NullTime
	completedAt    sql.NullTime
	scheduleAmount sql.NullFloat64
	scheduleMode   sql.NullString
	scheduleDay    sql.NullInt64
	scheduleActive sql.NullBool
	lastFiredMonth sql.NullTime
}

func (s *Service) fetchGoalRows(userID uuid.UUID) ([]goalRow, error) {
	rows, err := s.DB.Query(
		`SELECT g.id, g.name, g.icon_key, g.custom_icon_id, g.target, g.target_date, g.completed_at,
		        gs.amount, gs.mode, gs.day_of_month, gs.active, gs.last_fired_month
		 FROM goals g
		 LEFT JOIN goal_schedules gs ON gs.goal_id = g.id
		 WHERE g.user_id=$1 ORDER BY g.created_at ASC`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []goalRow
	for rows.Next() {
		var r goalRow
		if err := rows.Scan(
			&r.id, &r.name, &r.iconKey, &r.customIconID, &r.target, &r.targetDate, &r.completedAt,
			&r.scheduleAmount, &r.scheduleMode, &r.scheduleDay, &r.scheduleActive, &r.lastFiredMonth,
		); err != nil {
			continue
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// fetchProgress sums every goal's ledger in one query - the live
// replacement for the old computeGoalReserve formula. A goal with zero
// contributions still comes back at 0 via the LEFT JOIN, not omitted.
func (s *Service) fetchProgress(userID uuid.UUID) (map[uuid.UUID]float64, error) {
	rows, err := s.DB.Query(
		`SELECT g.id, COALESCE(SUM(c.amount), 0)
		 FROM goals g
		 LEFT JOIN goal_contributions c ON c.goal_id = g.id
		 WHERE g.user_id=$1
		 GROUP BY g.id`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make(map[uuid.UUID]float64)
	for rows.Next() {
		var id uuid.UUID
		var total float64
		if err := rows.Scan(&id, &total); err != nil {
			continue
		}
		out[id] = total
	}
	return out, rows.Err()
}

func (s *Service) fetchContributions(userID uuid.UUID) (map[uuid.UUID][]contribution, error) {
	rows, err := s.DB.Query(
		`SELECT c.goal_id, c.id, c.amount, c.occurred_at, c.source
		 FROM goal_contributions c
		 JOIN goals g ON g.id = c.goal_id
		 WHERE g.user_id=$1
		 ORDER BY c.occurred_at ASC`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make(map[uuid.UUID][]contribution)
	for rows.Next() {
		var goalID uuid.UUID
		var c contribution
		var occurredAt time.Time
		if err := rows.Scan(&goalID, &c.ID, &c.Amount, &occurredAt, &c.Source); err != nil {
			continue
		}
		c.OccurredAt = occurredAt.Format("2006-01-02")
		out[goalID] = append(out[goalID], c)
	}
	return out, rows.Err()
}

// materializeDueSchedules turns any active schedule whose day has arrived
// this month - and hasn't fired yet - into a real 'scheduled'
// goal_contributions row, then stamps last_fired_month so it never fires
// twice. Run at the top of every GetGoals call; a schedule whose day
// hasn't arrived yet is left alone and only shows up as NextContribution.
func (s *Service) materializeDueSchedules(userID uuid.UUID) error {
	now := time.Now().In(user.Location(s.DB, userID))
	monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location())

	tx, err := s.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	rows, err := tx.Query(
		`SELECT gs.goal_id, gs.amount, gs.mode, gs.day_of_month, g.target, g.target_date,
		        COALESCE((SELECT SUM(c.amount) FROM goal_contributions c WHERE c.goal_id = gs.goal_id), 0)
		 FROM goal_schedules gs
		 JOIN goals g ON g.id = gs.goal_id
		 WHERE g.user_id=$1 AND gs.active AND g.completed_at IS NULL
		   AND gs.day_of_month <= $2
		   AND (gs.last_fired_month IS NULL OR gs.last_fired_month < $3)`,
		userID, now.Day(), monthStart,
	)
	if err != nil {
		return err
	}
	type due struct {
		goalID     uuid.UUID
		amount     sql.NullFloat64
		mode       string
		dayOfMonth int
		target     sql.NullFloat64
		targetDate sql.NullTime
		progress   float64
	}
	var pending []due
	for rows.Next() {
		var d due
		if err := rows.Scan(&d.goalID, &d.amount, &d.mode, &d.dayOfMonth, &d.target, &d.targetDate, &d.progress); err != nil {
			rows.Close()
			return err
		}
		pending = append(pending, d)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}

	for _, d := range pending {
		// An "auto" schedule with nothing to compute from yet (no target/
		// date, or already met) is left alone entirely - not fired, and
		// last_fired_month untouched, so it fires as soon as those become
		// true instead of having missed its chance for the month.
		amount, ok := resolveScheduleAmount(d.mode, d.amount, d.target, d.targetDate, d.progress, now)
		if !ok {
			continue
		}
		occurredAt := time.Date(now.Year(), now.Month(), d.dayOfMonth, 0, 0, 0, 0, now.Location())
		if _, err := tx.Exec(
			`INSERT INTO goal_contributions (goal_id, amount, occurred_at, source) VALUES ($1,$2,$3,'scheduled')`,
			d.goalID, amount, occurredAt,
		); err != nil {
			return err
		}
		if _, err := tx.Exec(
			`UPDATE goal_schedules SET last_fired_month=$1 WHERE goal_id=$2`,
			monthStart, d.goalID,
		); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// monthsUntil counts whole calendar months from now to target, rounding
// down (a target on the 3rd with now on the 20th doesn't count the
// current month as one still "ahead"). Floored at 1 so a target date in
// the past or this month still yields a finite (if urgent) suggestion
// rather than dividing by zero.
func monthsUntil(now, target time.Time) int {
	months := (target.Year()-now.Year())*12 + int(target.Month()) - int(now.Month())
	if target.Day() < now.Day() {
		months--
	}
	if months < 1 {
		months = 1
	}
	return months
}

// suggestedMonthlyPace is the one place the target-date-driven pace lives:
// (target - progress) / monthsRemaining, recalculated live every time this
// is called rather than pinned once at goal creation - a deposit or a
// missed month changes what's still needed, so the suggestion adapts
// instead of drifting.
func suggestedMonthlyPace(target sql.NullFloat64, targetDate sql.NullTime, progress float64, now time.Time) *float64 {
	if !target.Valid || !targetDate.Valid {
		return nil
	}
	remaining := target.Float64 - progress
	if remaining <= 0 {
		return nil
	}
	pace := remaining / float64(monthsUntil(now, targetDate.Time))
	return &pace
}

// IsValidScheduleMode reports whether v is one of the two values
// goal_schedules_mode_chk allows - mirrors items/core.go's
// IsValidPlanningVisibility for the same tri-state-column shape (here,
// "off" is the row's absence, not a third enum value - see
// 00026_goal_schedule_mode.sql).
func IsValidScheduleMode(v string) bool {
	return v == "fixed" || v == "auto"
}

// resolveScheduleAmount is the amount a schedule should actually deposit
// right now: the stored fixed number for "fixed" mode, or the exact same
// live suggestedMonthlyPace formula for "auto" - never a stale number,
// since a deposit or an approaching date changes what's still needed.
// ok is false when "auto" has nothing to compute from (no target/date,
// or the target's already met) - the caller treats the schedule as inert
// until that changes, rather than firing/showing a fabricated number.
func resolveScheduleAmount(mode string, storedAmount sql.NullFloat64, target sql.NullFloat64, targetDate sql.NullTime, progress float64, now time.Time) (float64, bool) {
	if mode == "auto" {
		pace := suggestedMonthlyPace(target, targetDate, progress, now)
		if pace == nil {
			return 0, false
		}
		return *pace, true
	}
	if !storedAmount.Valid {
		return 0, false
	}
	return storedAmount.Float64, true
}

// nextScheduledDate is this month's day_of_month if it is still ahead and
// this month hasn't been handled yet, otherwise next month's.
func nextScheduledDate(dayOfMonth int, lastFiredMonth sql.NullTime, now time.Time) time.Time {
	thisMonth := time.Date(now.Year(), now.Month(), dayOfMonth, 0, 0, 0, 0, now.Location())
	if dayOfMonth >= now.Day() && !handledThisMonth(lastFiredMonth, now) {
		return thisMonth
	}
	return thisMonth.AddDate(0, 1, 0)
}

func handledThisMonth(lastFiredMonth sql.NullTime, now time.Time) bool {
	monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location())
	return lastFiredMonth.Valid && !lastFiredMonth.Time.Before(monthStart)
}

// lastFiredAfterWrite is the last_fired_month a schedule gets when it is
// created, resumed or changed. If its day has already come this month, the
// month counts as handled: changes take effect from the next occurrence and
// never backdate a deposit. (Turning auto-save off and on again used to add
// a fresh deposit dated to the schedule day every time.)
func lastFiredAfterWrite(existing sql.NullTime, dayOfMonth int, now time.Time) sql.NullTime {
	if dayOfMonth > now.Day() || handledThisMonth(existing, now) {
		return existing
	}
	monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location())
	return sql.NullTime{Time: monthStart, Valid: true}
}

func (s *Service) loadGoals(userID uuid.UUID) ([]goalResponse, error) {
	if err := s.materializeDueSchedules(userID); err != nil {
		return nil, err
	}
	rows, err := s.fetchGoalRows(userID)
	if err != nil {
		return nil, err
	}
	progress, err := s.fetchProgress(userID)
	if err != nil {
		return nil, err
	}
	contributions, err := s.fetchContributions(userID)
	if err != nil {
		return nil, err
	}

	now := time.Now().In(user.Location(s.DB, userID))
	out := make([]goalResponse, 0, len(rows))
	for _, r := range rows {
		p := progress[r.id]
		// contributions[r.id] is nil (not an empty slice) for a goal with
		// zero deposits - fetchContributions only ever adds a map entry per
		// row scanned, never a zero-value one - and a nil slice marshals to
		// JSON null, not [], which crashed the frontend's goal.contributions
		// .length. Force it to [] here instead.
		cs := contributions[r.id]
		if cs == nil {
			cs = []contribution{}
		}
		g := goalResponse{
			ID:            r.id,
			Name:          r.name,
			Progress:      moneyfmt.FormatAmount(p),
			Completed:     r.completedAt.Valid,
			Contributions: cs,
		}
		if r.iconKey.Valid {
			iconKey := r.iconKey.String
			g.IconKey = &iconKey
		}
		if r.customIconID.Valid {
			customIconID := r.customIconID.UUID
			g.CustomIconID = &customIconID
		}
		if r.target.Valid {
			v := moneyfmt.FormatAmount(r.target.Float64)
			g.Target = &v
		}
		if r.targetDate.Valid {
			v := r.targetDate.Time.Format("2006-01-02")
			g.TargetDate = &v
			if pace := suggestedMonthlyPace(r.target, r.targetDate, p, now); pace != nil {
				v := moneyfmt.FormatAmount(*pace)
				g.SuggestedMonthlyPace = &v
			}
		}
		// scheduleDay (NOT NULL on goal_schedules) rather than
		// scheduleAmount signals "a schedule row exists" now that amount
		// is nullable for "auto" mode.
		if r.scheduleDay.Valid {
			amount, ok := resolveScheduleAmount(r.scheduleMode.String, r.scheduleAmount, r.target, r.targetDate, p, now)
			g.Schedule = &schedule{
				Mode:       r.scheduleMode.String,
				DayOfMonth: int(r.scheduleDay.Int64),
				Active:     r.scheduleActive.Bool,
			}
			if ok {
				formatted := moneyfmt.FormatAmount(amount)
				g.Schedule.Amount = &formatted
			}
			if ok && r.scheduleActive.Bool && !r.completedAt.Valid {
				next := nextScheduledDate(int(r.scheduleDay.Int64), r.lastFiredMonth, now)
				g.NextContribution = &nextContribution{
					Date:   next.Format("2006-01-02"),
					Amount: moneyfmt.FormatAmount(amount),
				}
			}
		}
		out = append(out, g)
	}
	return out, nil
}

// pickGoal finds one goal in an already-loaded list - every mutating
// handler below returns just the one goal it affected (matching
// server/items' single-resource convention), rather than the whole list;
// re-running loadGoals and filtering is simplest and cheap at the scale a
// user's goal count ever reaches.
func pickGoal(goals []goalResponse, id uuid.UUID) *goalResponse {
	for i := range goals {
		if goals[i].ID == id {
			return &goals[i]
		}
	}
	return nil
}

// TotalGoalsReserve sums every non-completed goal's live progress - what
// server/expenses' computeExpensesSummary subtracts from "safe to spend".
// A completed goal's money has been "spent" on the thing it was for, so it
// no longer needs to stay reserved.
func (s *Service) TotalGoalsReserve(userID uuid.UUID) (float64, error) {
	if err := s.materializeDueSchedules(userID); err != nil {
		return 0, err
	}
	var total sql.NullFloat64
	err := s.DB.QueryRow(
		`SELECT COALESCE(SUM(c.amount), 0)
		 FROM goal_contributions c
		 JOIN goals g ON g.id = c.goal_id
		 WHERE g.user_id=$1 AND g.completed_at IS NULL`,
		userID,
	).Scan(&total)
	return total.Float64, err
}

// GetGoals - GET /users/me/goals - wrapped in requireAuth (see main.go)
func (s *Service) GetGoals(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	goals, err := s.loadGoals(userID)
	if err != nil {
		log.Println("Error loading goals:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, goals)
}

type createGoalRequest struct {
	Name         string   `json:"name"`
	IconKey      *string  `json:"iconKey"`
	CustomIconID *string  `json:"customIconId"`
	Target       *float64 `json:"target"`
	TargetDate   *string  `json:"targetDate"`
}

var errTargetDatePast = errors.New("target date can't be in the past")

// parseTargetDate rejects a date before today unless it's the one the goal
// already has, so an overdue goal stays editable.
func parseTargetDate(raw *string, today time.Time, current sql.NullTime) (any, error) {
	if raw == nil || strings.TrimSpace(*raw) == "" {
		return nil, nil
	}
	t, err := time.Parse("2006-01-02", *raw)
	if err != nil {
		return nil, err
	}
	if t.Before(today) && !(current.Valid && current.Time.Equal(t)) {
		return nil, errTargetDatePast
	}
	return t, nil
}

func targetDateErrorResponse(c *echo.Context, err error) error {
	if errors.Is(err, errTargetDatePast) {
		return c.JSON(400, err.Error())
	}
	return c.JSON(400, "invalid target date")
}

// resolveIconFields validates a goal's requested icon override - at most
// one of iconKey/customIconID, mirroring server/items' SetIcon (see
// server/items/icon.go): iconKey must match the shared iconkey format,
// customIconID must be one of this user's own uploads. Neither set clears
// the override, falling back to GoalIcon's fixed default.
func (s *Service) resolveIconFields(userID uuid.UUID, iconKey, customIconID *string) (any, any, error) {
	if iconKey != nil && customIconID != nil {
		return nil, nil, ErrIconConflict
	}
	if iconKey != nil {
		if !iconkey.Valid(*iconKey) {
			return nil, nil, ErrInvalidIconKey
		}
		return *iconKey, nil, nil
	}
	if customIconID != nil {
		id, err := uuid.Parse(*customIconID)
		if err != nil {
			return nil, nil, ErrCustomIconNotFound
		}
		var owned bool
		if err := s.DB.QueryRow(
			`SELECT EXISTS(SELECT 1 FROM custom_icons WHERE id=$1 AND user_id=$2)`,
			id, userID,
		).Scan(&owned); err != nil {
			return nil, nil, err
		}
		if !owned {
			return nil, nil, ErrCustomIconNotFound
		}
		return nil, id, nil
	}
	return nil, nil, nil
}

func iconFieldsErrorResponse(c *echo.Context, err error) error {
	switch {
	case errors.Is(err, ErrIconConflict), errors.Is(err, ErrInvalidIconKey):
		return c.JSON(400, err.Error())
	case errors.Is(err, ErrCustomIconNotFound):
		return c.JSON(404, err.Error())
	default:
		log.Println("Error resolving goal icon:", err)
		return c.JSON(500, "internal server error")
	}
}

// CreateGoal - POST /users/me/goals - wrapped in requireAuth.
func (s *Service) CreateGoal(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	var req createGoalRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return c.JSON(400, "name is required")
	}
	if req.Target != nil && *req.Target < 0 {
		return c.JSON(400, "target must be non-negative")
	}
	if req.TargetDate != nil && strings.TrimSpace(*req.TargetDate) != "" && req.Target == nil {
		return c.JSON(400, "a target date needs a target amount")
	}
	targetDate, err := parseTargetDate(req.TargetDate, user.Today(s.DB, userID), sql.NullTime{})
	if err != nil {
		return targetDateErrorResponse(c, err)
	}
	iconKeyVal, customIconIDVal, err := s.resolveIconFields(userID, req.IconKey, req.CustomIconID)
	if err != nil {
		return iconFieldsErrorResponse(c, err)
	}

	var targetVal any
	if req.Target != nil {
		targetVal = *req.Target
	}
	var newID uuid.UUID
	if err := s.DB.QueryRow(
		`INSERT INTO goals (user_id, name, icon_key, custom_icon_id, target, target_date)
		 VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
		userID, name, iconKeyVal, customIconIDVal, targetVal, targetDate,
	).Scan(&newID); err != nil {
		log.Println("Error creating goal:", err)
		return c.JSON(500, "internal server error")
	}
	goals, err := s.loadGoals(userID)
	if err != nil {
		log.Println("Error reloading goals:", err)
		return c.JSON(500, "internal server error")
	}
	g := pickGoal(goals, newID)
	if g == nil {
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, g)
}

type updateGoalRequest struct {
	Name         string   `json:"name"`
	IconKey      *string  `json:"iconKey"`
	CustomIconID *string  `json:"customIconId"`
	Target       *float64 `json:"target"`
	TargetDate   *string  `json:"targetDate"`
}

// UpdateGoal - PATCH /users/me/goals/:id - wrapped in requireAuth.
// Sending target as null clears it (and target_date with it, since a date
// with no target isn't meaningful); sending targetDate as null/empty
// clears just the date, keeping the target.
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
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return c.JSON(400, "name is required")
	}
	if req.Target != nil && *req.Target < 0 {
		return c.JSON(400, "target must be non-negative")
	}
	if req.TargetDate != nil && strings.TrimSpace(*req.TargetDate) != "" && req.Target == nil {
		return c.JSON(400, "a target date needs a target amount")
	}
	var currentTargetDate sql.NullTime
	if err := s.DB.QueryRow(`SELECT target_date FROM goals WHERE id=$1 AND user_id=$2`, goalID, userID).Scan(&currentTargetDate); err != nil {
		if err == sql.ErrNoRows {
			return c.JSON(404, "goal not found")
		}
		log.Println("Error loading goal:", err)
		return c.JSON(500, "internal server error")
	}
	targetDate, err := parseTargetDate(req.TargetDate, user.Today(s.DB, userID), currentTargetDate)
	if err != nil {
		return targetDateErrorResponse(c, err)
	}
	iconKeyVal, customIconIDVal, err := s.resolveIconFields(userID, req.IconKey, req.CustomIconID)
	if err != nil {
		return iconFieldsErrorResponse(c, err)
	}

	var targetVal any
	if req.Target != nil {
		targetVal = *req.Target
	} else {
		targetDate = nil
	}
	res, err := s.DB.Exec(
		`UPDATE goals SET name=$1, icon_key=$2, custom_icon_id=$3, target=$4, target_date=$5
		 WHERE id=$6 AND user_id=$7`,
		name, iconKeyVal, customIconIDVal, targetVal, targetDate, goalID, userID,
	)
	if err != nil {
		log.Println("Error updating goal:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "goal not found")
	}
	goals, err := s.loadGoals(userID)
	if err != nil {
		log.Println("Error reloading goals:", err)
		return c.JSON(500, "internal server error")
	}
	g := pickGoal(goals, goalID)
	if g == nil {
		return c.JSON(404, "goal not found")
	}
	return c.JSON(200, g)
}

// DeleteGoal - DELETE /users/me/goals/:id - wrapped in requireAuth.
// Cascades to its contributions and schedule (see the FK ON DELETE
// CASCADE in the migration) - nothing else to clean up.
func (s *Service) DeleteGoal(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	goalID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid goal id")
	}
	res, err := s.DB.Exec("DELETE FROM goals WHERE id=$1 AND user_id=$2", goalID, userID)
	if err != nil {
		log.Println("Error deleting goal:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "goal not found")
	}
	goals, err := s.loadGoals(userID)
	if err != nil {
		log.Println("Error reloading goals:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, goals)
}

type contributeGoalRequest struct {
	Amount float64 `json:"amount"`
	// Force skips the over-balance confirmation below - set once the
	// frontend has already shown the warning and the user chose to
	// continue anyway.
	Force bool `json:"force"`
}

// Shared between ContributeGoal and AdjustGoalProgress - both can push the
// total reserve past the real balance in one step, so both warn the same
// way and let the caller retry with force:true.
type reserveNeedsConfirmation struct {
	NeedsConfirmation bool   `json:"needsConfirmation"`
	CurrentBalance    string `json:"currentBalance"`
	ResultingReserve  string `json:"resultingReserve"`
}

// ContributeGoal - POST /users/me/goals/:id/contribute - wrapped in
// requireAuth. A one-off manual deposit - inserts one ledger row, doesn't
// touch the goal's schedule.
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
	var owned bool
	if err := s.DB.QueryRow("SELECT EXISTS(SELECT 1 FROM goals WHERE id=$1 AND user_id=$2)", goalID, userID).Scan(&owned); err != nil {
		log.Println("Error checking goal ownership:", err)
		return c.JSON(500, "internal server error")
	}
	if !owned {
		return c.JSON(404, "goal not found")
	}

	// A manual deposit is a one-shot, immediate commitment - unlike a
	// schedule (whose impact lands gradually, one month at a time, and is
	// already self-correcting via safe-to-spend), it can push the total
	// reserve past the real balance in a single click with zero warning.
	// Scoped to manual deposits only; see the plan doc for why schedules
	// don't need the same check.
	if !req.Force {
		currentBalance, err := balance.Current(s.DB, userID)
		if err != nil {
			log.Println("Error loading current balance:", err)
			return c.JSON(500, "internal server error")
		}
		existingReserve, err := s.TotalGoalsReserve(userID)
		if err != nil {
			log.Println("Error loading existing reserve:", err)
			return c.JSON(500, "internal server error")
		}
		resultingReserve := existingReserve + req.Amount
		if resultingReserve > currentBalance {
			return c.JSON(200, reserveNeedsConfirmation{
				NeedsConfirmation: true,
				CurrentBalance:    moneyfmt.FormatAmount(currentBalance),
				ResultingReserve:  moneyfmt.FormatAmount(resultingReserve),
			})
		}
	}

	if _, err := s.DB.Exec(
		"INSERT INTO goal_contributions (goal_id, amount, source) VALUES ($1,$2,'manual')",
		goalID, req.Amount,
	); err != nil {
		log.Println("Error adding contribution:", err)
		return c.JSON(500, "internal server error")
	}
	goals, err := s.loadGoals(userID)
	if err != nil {
		log.Println("Error reloading goals:", err)
		return c.JSON(500, "internal server error")
	}
	g := pickGoal(goals, goalID)
	if g == nil {
		return c.JSON(404, "goal not found")
	}
	return c.JSON(200, g)
}

type setScheduleRequest struct {
	Mode       string  `json:"mode"`
	Amount     float64 `json:"amount"`
	DayOfMonth int     `json:"dayOfMonth"`
	Active     bool    `json:"active"`
}

// SetGoalSchedule - PUT /users/me/goals/:id/schedule - wrapped in
// requireAuth. Upserts the goal's one recurring auto-save schedule; see
// lastFiredAfterWrite for why a write never backdates a deposit.
func (s *Service) SetGoalSchedule(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	goalID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid goal id")
	}
	var req setScheduleRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if !IsValidScheduleMode(req.Mode) {
		return c.JSON(400, "invalid schedule mode")
	}
	// "auto" derives its amount live (resolveScheduleAmount) every time
	// the goal is read - nothing to validate or store here.
	if req.Mode == "fixed" && req.Amount <= 0 {
		return c.JSON(400, "amount must be positive")
	}
	if req.DayOfMonth < 1 || req.DayOfMonth > 28 {
		return c.JSON(400, "day of month must be between 1 and 28")
	}
	var owned bool
	if err := s.DB.QueryRow("SELECT EXISTS(SELECT 1 FROM goals WHERE id=$1 AND user_id=$2)", goalID, userID).Scan(&owned); err != nil {
		log.Println("Error checking goal ownership:", err)
		return c.JSON(500, "internal server error")
	}
	if !owned {
		return c.JSON(404, "goal not found")
	}
	var amountParam any
	if req.Mode == "fixed" {
		amountParam = req.Amount
	}
	var existing sql.NullTime
	err = s.DB.QueryRow("SELECT last_fired_month FROM goal_schedules WHERE goal_id=$1", goalID).Scan(&existing)
	if err != nil && err != sql.ErrNoRows {
		log.Println("Error reading goal schedule:", err)
		return c.JSON(500, "internal server error")
	}
	lastFired := lastFiredAfterWrite(existing, req.DayOfMonth, time.Now().In(user.Location(s.DB, userID)))
	if _, err := s.DB.Exec(
		`INSERT INTO goal_schedules (goal_id, amount, mode, day_of_month, active, last_fired_month)
		 VALUES ($1,$2,$3,$4,$5,$6)
		 ON CONFLICT (goal_id) DO UPDATE SET amount=$2, mode=$3, day_of_month=$4, active=$5, last_fired_month=$6`,
		goalID, amountParam, req.Mode, req.DayOfMonth, req.Active, lastFired,
	); err != nil {
		log.Println("Error setting goal schedule:", err)
		return c.JSON(500, "internal server error")
	}
	goals, err := s.loadGoals(userID)
	if err != nil {
		log.Println("Error reloading goals:", err)
		return c.JSON(500, "internal server error")
	}
	g := pickGoal(goals, goalID)
	if g == nil {
		return c.JSON(404, "goal not found")
	}
	return c.JSON(200, g)
}

// PauseGoalSchedule - POST /users/me/goals/:id/schedule/pause - wrapped in
// requireAuth. Turns auto-save off but keeps the schedule row, so it
// remembers which month it already saved for when it is turned back on.
func (s *Service) PauseGoalSchedule(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	goalID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid goal id")
	}
	if _, err := s.DB.Exec(
		`UPDATE goal_schedules SET active=false WHERE goal_id=$1 AND goal_id IN (SELECT id FROM goals WHERE user_id=$2)`,
		goalID, userID,
	); err != nil {
		log.Println("Error pausing goal schedule:", err)
		return c.JSON(500, "internal server error")
	}
	goals, err := s.loadGoals(userID)
	if err != nil {
		log.Println("Error reloading goals:", err)
		return c.JSON(500, "internal server error")
	}
	g := pickGoal(goals, goalID)
	if g == nil {
		return c.JSON(404, "goal not found")
	}
	return c.JSON(200, g)
}

// CompleteGoal - POST /users/me/goals/:id/complete - wrapped in
// requireAuth. Marks a goal as done (the thing was bought/paid for),
// releasing its reserved amount from "safe to spend" - see
// TotalGoalsReserve's completed_at IS NULL filter.
func (s *Service) CompleteGoal(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	goalID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid goal id")
	}
	res, err := s.DB.Exec(
		"UPDATE goals SET completed_at=now() WHERE id=$1 AND user_id=$2 AND completed_at IS NULL",
		goalID, userID,
	)
	if err != nil {
		log.Println("Error completing goal:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "goal not found")
	}
	goals, err := s.loadGoals(userID)
	if err != nil {
		log.Println("Error reloading goals:", err)
		return c.JSON(500, "internal server error")
	}
	g := pickGoal(goals, goalID)
	if g == nil {
		return c.JSON(404, "goal not found")
	}
	return c.JSON(200, g)
}

// ReopenGoal - DELETE /users/me/goals/:id/complete - wrapped in
// requireAuth. The exact reverse of CompleteGoal (the same
// PUT-sets/DELETE-removes pair /goals/:id/schedule already uses): puts a
// goal marked done by mistake, or one the user decided to keep saving
// toward after all, back among TotalGoalsReserve's completed_at IS NULL
// goals - its progress counts against safe-to-spend again.
func (s *Service) ReopenGoal(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	goalID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid goal id")
	}
	res, err := s.DB.Exec(
		"UPDATE goals SET completed_at=NULL WHERE id=$1 AND user_id=$2 AND completed_at IS NOT NULL",
		goalID, userID,
	)
	if err != nil {
		log.Println("Error reopening goal:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "goal not found")
	}
	goals, err := s.loadGoals(userID)
	if err != nil {
		log.Println("Error reloading goals:", err)
		return c.JSON(500, "internal server error")
	}
	g := pickGoal(goals, goalID)
	if g == nil {
		return c.JSON(404, "goal not found")
	}
	return c.JSON(200, g)
}

type adjustProgressRequest struct {
	Progress float64 `json:"progress"`
	// Same meaning as contributeGoalRequest.Force - set once the frontend
	// has already shown the over-balance warning and the user chose to
	// continue anyway.
	Force bool `json:"force"`
}

// AdjustGoalProgress - PATCH /users/me/goals/:id/progress - wrapped in
// requireAuth. Directly corrects a goal's total progress, mirroring
// server/items' adjustStockCount - the ledger otherwise only grows via a
// positive ContributeGoal deposit, with no way to fix a wrong total short
// of an offsetting manual deposit that would misrepresent it as a real
// contribution. Inserts one signed row for just the difference (source
// 'adjustment', see 00025_goal_contribution_adjustment.sql) rather than
// rewriting history, so the ledger stays an honest append-only record.
func (s *Service) AdjustGoalProgress(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	goalID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid goal id")
	}
	var req adjustProgressRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if req.Progress < 0 {
		return c.JSON(400, "progress must be non-negative")
	}

	progress, err := s.fetchProgress(userID)
	if err != nil {
		log.Println("Error loading progress:", err)
		return c.JSON(500, "internal server error")
	}
	// fetchProgress's LEFT JOIN means every goal this user owns appears
	// here, even at 0 - a missing key means it's not theirs, or doesn't
	// exist.
	currentProgress, owned := progress[goalID]
	if !owned {
		return c.JSON(404, "goal not found")
	}
	delta := req.Progress - currentProgress
	if delta == 0 {
		goals, err := s.loadGoals(userID)
		if err != nil {
			log.Println("Error reloading goals:", err)
			return c.JSON(500, "internal server error")
		}
		g := pickGoal(goals, goalID)
		if g == nil {
			return c.JSON(404, "goal not found")
		}
		return c.JSON(200, g)
	}

	// An upward correction increases the reserve exactly like a manual
	// deposit does, and gets the same one-time over-balance warning; a
	// downward correction only ever frees up balance, so it's never
	// blocked - mirrors ContributeGoal's own force-gated check above.
	if delta > 0 && !req.Force {
		currentBalance, err := balance.Current(s.DB, userID)
		if err != nil {
			log.Println("Error loading current balance:", err)
			return c.JSON(500, "internal server error")
		}
		existingReserve, err := s.TotalGoalsReserve(userID)
		if err != nil {
			log.Println("Error loading existing reserve:", err)
			return c.JSON(500, "internal server error")
		}
		resultingReserve := existingReserve + delta
		if resultingReserve > currentBalance {
			return c.JSON(200, reserveNeedsConfirmation{
				NeedsConfirmation: true,
				CurrentBalance:    moneyfmt.FormatAmount(currentBalance),
				ResultingReserve:  moneyfmt.FormatAmount(resultingReserve),
			})
		}
	}

	if _, err := s.DB.Exec(
		"INSERT INTO goal_contributions (goal_id, amount, source) VALUES ($1,$2,'adjustment')",
		goalID, delta,
	); err != nil {
		log.Println("Error adjusting goal progress:", err)
		return c.JSON(500, "internal server error")
	}
	goals, err := s.loadGoals(userID)
	if err != nil {
		log.Println("Error reloading goals:", err)
		return c.JSON(500, "internal server error")
	}
	g := pickGoal(goals, goalID)
	if g == nil {
		return c.JSON(404, "goal not found")
	}
	return c.JSON(200, g)
}
