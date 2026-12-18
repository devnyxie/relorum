// Package goals is the goals domain: a user can hold any number of named
// goals (an iPhone, an apartment down payment, a car), each with its own
// contribution ledger. Nothing here is a cached running total - progress is
// always derived from goal_contributions, the same convention server/items
// uses for stock counts. How goal money sits on accounts is in money.go; the
// monthly auto-save in schedule.go.
package goals

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"strings"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/iconkey"
	"github.com/devnyxie/relorum/moneyfmt"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type Service struct {
	DB *sql.DB
	FX *fx.Service
}

func NewService(db *sql.DB, fxSvc *fx.Service) *Service {
	return &Service{DB: db, FX: fxSvc}
}

// ErrIconConflict/ErrInvalidIconKey/ErrCustomIconNotFound mirror
// server/items' own icon-override errors (see server/items/core.go,
// server/items/icon.go) - the same choice (a catalog key, xor a custom
// upload, xor neither for the default), the same failure modes.
var (
	ErrIconConflict       = errors.New("a goal can have at most one icon override at a time")
	ErrInvalidIconKey     = errors.New("invalid icon key")
	ErrCustomIconNotFound = errors.New("custom icon not found")
)

// contribution is one ledger entry: money set aside on (or taken back from)
// an account, in that account's currency.
type contribution struct {
	ID         uuid.UUID `json:"id"`
	AccountID  uuid.UUID `json:"accountId"`
	Amount     string    `json:"amount"`
	OccurredAt string    `json:"occurredAt"`
	Source     string    `json:"source"`
}

// holding is what one account holds for the goal: Amount in the account's
// currency, InGoalCurrency at today's rate (nil when no rate covers it).
type holding struct {
	AccountID      uuid.UUID `json:"accountId"`
	Amount         string    `json:"amount"`
	InGoalCurrency *string   `json:"inGoalCurrency"`
}

type schedule struct {
	AccountID uuid.UUID `json:"accountId"`
	// Amount, in the account's currency, is a concrete number whenever
	// there's one to show - for "auto" it's the live suggested pace, so the
	// frontend never duplicates that formula. Omitted when "auto" has
	// nothing to derive it from yet (no target/date).
	Amount     *string `json:"amount,omitempty"`
	Mode       string  `json:"mode"`
	DayOfMonth int     `json:"dayOfMonth"`
	Active     bool    `json:"active"`
}

type nextContribution struct {
	Date      string    `json:"date"`
	AccountID uuid.UUID `json:"accountId"`
	Amount    string    `json:"amount"`
}

type goalResponse struct {
	ID           uuid.UUID  `json:"id"`
	Name         string     `json:"name"`
	IconKey      *string    `json:"iconKey,omitempty"`
	CustomIconID *uuid.UUID `json:"customIconId,omitempty"`
	// Target, Progress and SuggestedMonthlyPace are in Currency; PrimaryRate
	// converts them to the primary currency at today's rate, nil when unrated.
	Target               *string           `json:"target,omitempty"`
	TargetDate           *string           `json:"targetDate,omitempty"`
	Progress             string            `json:"progress"`
	SuggestedMonthlyPace *string           `json:"suggestedMonthlyPace,omitempty"`
	Schedule             *schedule         `json:"schedule,omitempty"`
	NextContribution     *nextContribution `json:"nextContribution,omitempty"`
	Completed            bool              `json:"completed"`
	Holdings             []holding         `json:"holdings"`
	Contributions        []contribution    `json:"contributions"`
	Currency             string            `json:"currency"`
	PrimaryRate          *float64          `json:"primaryRate"`
}

type goalRow struct {
	id              uuid.UUID
	name            string
	iconKey         sql.NullString
	customIconID    uuid.NullUUID
	target          sql.NullFloat64
	targetDate      sql.NullTime
	completedAt     sql.NullTime
	currency        string
	scheduleAccount uuid.NullUUID
	scheduleCurr    sql.NullString
	scheduleAmount  sql.NullFloat64
	scheduleMode    sql.NullString
	scheduleDay     sql.NullInt64
	scheduleActive  sql.NullBool
	lastFiredMonth  sql.NullTime
}

func (s *Service) fetchGoalRows(userID uuid.UUID) ([]goalRow, error) {
	rows, err := s.DB.Query(
		`SELECT g.id, g.name, g.icon_key, g.custom_icon_id, g.target, g.target_date, g.completed_at, g.currency,
		        gs.account_id, a.currency, gs.amount, gs.mode, gs.day_of_month, gs.active, gs.last_fired_month
		 FROM goals g
		 LEFT JOIN goal_schedules gs ON gs.goal_id = g.id
		 LEFT JOIN accounts a ON a.id = gs.account_id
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
			&r.id, &r.name, &r.iconKey, &r.customIconID, &r.target, &r.targetDate, &r.completedAt, &r.currency,
			&r.scheduleAccount, &r.scheduleCurr, &r.scheduleAmount, &r.scheduleMode, &r.scheduleDay, &r.scheduleActive, &r.lastFiredMonth,
		); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *Service) fetchContributions(userID uuid.UUID) (map[uuid.UUID][]contribution, error) {
	rows, err := s.DB.Query(
		`SELECT c.goal_id, c.id, c.account_id, c.amount, c.occurred_at, c.source
		 FROM goal_contributions c
		 JOIN goals g ON g.id = c.goal_id
		 WHERE g.user_id=$1
		 ORDER BY c.occurred_at ASC, c.created_at ASC`,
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
		if err := rows.Scan(&goalID, &c.ID, &c.AccountID, &c.Amount, &occurredAt, &c.Source); err != nil {
			return nil, err
		}
		c.OccurredAt = occurredAt.Format("2006-01-02")
		out[goalID] = append(out[goalID], c)
	}
	return out, rows.Err()
}

func (s *Service) loadGoals(ctx context.Context, userID uuid.UUID) ([]goalResponse, error) {
	if err := s.materializeDueSchedules(ctx, userID); err != nil {
		return nil, err
	}
	rows, err := s.fetchGoalRows(userID)
	if err != nil {
		return nil, err
	}
	sn, err := s.snapshot(ctx, userID)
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
		p := sn.progress(r.id)
		cs := contributions[r.id]
		if cs == nil {
			cs = []contribution{}
		}
		g := goalResponse{
			ID:            r.id,
			Name:          r.name,
			Progress:      moneyfmt.FormatAmount(p),
			Completed:     r.completedAt.Valid,
			Holdings:      sn.holdings(r.id),
			Contributions: cs,
			Currency:      r.currency,
		}
		if rate, ok := sn.rates.Rate(r.currency, sn.primary, sn.today); ok {
			g.PrimaryRate = &rate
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
		if r.scheduleDay.Valid {
			amount, ok := sn.scheduleAmount(r.id, r.scheduleCurr.String, r.scheduleMode.String, r.scheduleAmount, r.target, r.targetDate, now)
			g.Schedule = &schedule{
				AccountID:  r.scheduleAccount.UUID,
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
					Date:      next.Format("2006-01-02"),
					AccountID: r.scheduleAccount.UUID,
					Amount:    moneyfmt.FormatAmount(amount),
				}
			}
		}
		out = append(out, g)
	}
	return out, nil
}

// respondGoal answers a mutation with the one goal it affected, matching
// server/items' single-resource convention.
func (s *Service) respondGoal(c *echo.Context, userID, goalID uuid.UUID) error {
	goals, err := s.loadGoals(c.Request().Context(), userID)
	if err != nil {
		log.Println("Error reloading goals:", err)
		return c.JSON(500, "internal server error")
	}
	for i := range goals {
		if goals[i].ID == goalID {
			return c.JSON(200, goals[i])
		}
	}
	return c.JSON(404, "goal not found")
}

// GetGoals - GET /users/me/goals - wrapped in requireAuth (see main.go)
func (s *Service) GetGoals(c *echo.Context) error {
	goals, err := s.loadGoals(c.Request().Context(), auth.UserIDFromContext(c))
	if err != nil {
		log.Println("Error loading goals:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, goals)
}

type goalFields struct {
	Name         string   `json:"name"`
	IconKey      *string  `json:"iconKey"`
	CustomIconID *string  `json:"customIconId"`
	Target       *float64 `json:"target"`
	TargetDate   *string  `json:"targetDate"`
	// Currency is the goal's own: Target, progress and pace are in it.
	// Required on create; on update, omitted keeps it.
	Currency *string `json:"currency"`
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
// one of iconKey/customIconID, mirroring server/items' SetIcon: iconKey
// must match the shared iconkey format, customIconID must be one of this
// user's own uploads. Neither set clears the override.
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

// validFields checks what create and update share: the trimmed name, or
// what's wrong with the request.
func validFields(req goalFields) (name string, problem string) {
	name = strings.TrimSpace(req.Name)
	switch {
	case name == "":
		return "", "name is required"
	case req.Target != nil && *req.Target < 0:
		return "", "target must be non-negative"
	case req.TargetDate != nil && strings.TrimSpace(*req.TargetDate) != "" && req.Target == nil:
		return "", "a target date needs a target amount"
	}
	return name, ""
}

var errCurrency = errors.New("unsupported currency")

func (s *Service) checkCurrency(code string) error {
	ok, err := fx.Selectable(s.DB, code)
	if err == nil && !ok {
		err = errCurrency
	}
	return err
}

// CreateGoal - POST /users/me/goals - wrapped in requireAuth.
func (s *Service) CreateGoal(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	var req goalFields
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	name, problem := validFields(req)
	if problem != "" {
		return c.JSON(400, problem)
	}
	if req.Currency == nil {
		return c.JSON(400, "currency is required")
	}
	if err := s.checkCurrency(*req.Currency); err != nil {
		return moneyErrorResponse(c, err)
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
		`INSERT INTO goals (user_id, name, icon_key, custom_icon_id, target, target_date, currency)
		 VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
		userID, name, iconKeyVal, customIconIDVal, targetVal, targetDate, *req.Currency,
	).Scan(&newID); err != nil {
		log.Println("Error creating goal:", err)
		return c.JSON(500, "internal server error")
	}
	return s.respondGoal(c, userID, newID)
}

// UpdateGoal - PATCH /users/me/goals/:id - wrapped in requireAuth.
// Sending target as null clears it (and target_date with it, since a date
// with no target isn't meaningful); sending targetDate as null/empty
// clears just the date, keeping the target. A new currency converts the
// target once at today's rate; the money set aside stays where it is.
func (s *Service) UpdateGoal(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	goalID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid goal id")
	}
	var req goalFields
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	name, problem := validFields(req)
	if problem != "" {
		return c.JSON(400, problem)
	}
	var currentTargetDate sql.NullTime
	var currency string
	if err := s.DB.QueryRow(`SELECT target_date, currency FROM goals WHERE id=$1 AND user_id=$2`, goalID, userID).Scan(&currentTargetDate, &currency); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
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
	if req.Currency != nil && *req.Currency != currency {
		if err := s.checkCurrency(*req.Currency); err != nil {
			return moneyErrorResponse(c, err)
		}
		if req.Target != nil {
			today := user.Today(s.DB, userID)
			rates, err := s.FX.LoadTable(c.Request().Context(), today, today, []string{currency, *req.Currency})
			if err != nil {
				log.Println("Error loading rates:", err)
				return c.JSON(500, "internal server error")
			}
			rate, ok := rates.Rate(currency, *req.Currency, today)
			if !ok {
				return moneyErrorResponse(c, errUnrated)
			}
			targetVal = roundCents(*req.Target * rate)
		}
		currency = *req.Currency
	}
	if err := s.saveGoal(c.Request().Context(), userID, goalID, name, iconKeyVal, customIconIDVal, targetVal, targetDate, currency); err != nil {
		log.Println("Error updating goal:", err)
		return c.JSON(500, "internal server error")
	}
	return s.respondGoal(c, userID, goalID)
}

// saveGoal writes UpdateGoal's fields, settling an automatic auto-save
// first when the goal is left without a target or date.
func (s *Service) saveGoal(ctx context.Context, userID, goalID uuid.UUID, name string, iconKey, customIconID, target, targetDate any, currency string) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if target == nil || targetDate == nil {
		if err := s.settleAutoSchedule(ctx, tx, userID, goalID); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(
		`UPDATE goals SET name=$1, icon_key=$2, custom_icon_id=$3, target=$4, target_date=$5, currency=$6
		 WHERE id=$7 AND user_id=$8`,
		name, iconKey, customIconID, target, targetDate, currency, goalID, userID,
	); err != nil {
		return err
	}
	return tx.Commit()
}

// DeleteGoal - DELETE /users/me/goals/:id - wrapped in requireAuth.
// Cascades to its contributions and schedule, freeing what it set aside.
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
	return s.GetGoals(c)
}

func moneyErrorResponse(c *echo.Context, err error) error {
	switch {
	case errors.Is(err, errGoalNotFound):
		return c.JSON(404, err.Error())
	case errors.Is(err, errAccount), errors.Is(err, errCurrency), errors.Is(err, errUnrated), errors.Is(err, errOneAmount):
		return c.JSON(400, err.Error())
	default:
		log.Println("Error setting goal money aside:", err)
		return c.JSON(500, "internal server error")
	}
}

type contributeGoalRequest struct {
	AccountID string `json:"accountId"`
	accountAmount
	// Force skips the free-money confirmation - set once the user has seen
	// the warning and chose to continue anyway.
	Force bool `json:"force"`
}

// ContributeGoal - POST /users/me/goals/:id/contribute - wrapped in
// requireAuth. A one-off deposit on one account; doesn't touch the goal's
// schedule.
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
	accountID, err := uuid.Parse(req.AccountID)
	if err != nil {
		return c.JSON(400, errAccount.Error())
	}
	amount, err := s.inAccount(c.Request().Context(), userID, goalID, accountID, req.accountAmount)
	if err != nil {
		return moneyErrorResponse(c, err)
	}
	if amount <= 0 {
		return c.JSON(400, "amount must be positive")
	}
	confirm, err := s.setAside(userID, goalID, []holdingChange{{accountID: accountID, delta: amount}}, "manual", req.Force)
	if err != nil {
		return moneyErrorResponse(c, err)
	}
	if confirm != nil {
		return c.JSON(200, confirm)
	}
	return s.respondGoal(c, userID, goalID)
}

type setHoldingsRequest struct {
	Holdings []struct {
		AccountID string `json:"accountId"`
		accountAmount
	} `json:"holdings"`
	Force bool `json:"force"`
}

// SetGoalHoldings - PUT /users/me/goals/:id/holdings - wrapped in
// requireAuth. Sets what the goal holds on each named account (0 releases
// it); accounts not named keep theirs. Each change is one 'adjustment'
// entry, so the ledger stays an honest append-only record.
func (s *Service) SetGoalHoldings(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	goalID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid goal id")
	}
	var req setHoldingsRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	targets := map[uuid.UUID]float64{}
	for _, h := range req.Holdings {
		accountID, err := uuid.Parse(h.AccountID)
		if err != nil {
			return c.JSON(400, errAccount.Error())
		}
		amount, err := s.inAccount(c.Request().Context(), userID, goalID, accountID, h.accountAmount)
		if err != nil {
			return moneyErrorResponse(c, err)
		}
		if amount < 0 {
			return c.JSON(400, "amounts can't be negative")
		}
		if _, dup := targets[accountID]; dup {
			return c.JSON(400, "each account at most once")
		}
		targets[accountID] = amount
	}
	var owned bool
	if err := s.DB.QueryRow("SELECT EXISTS(SELECT 1 FROM goals WHERE id=$1 AND user_id=$2)", goalID, userID).Scan(&owned); err != nil {
		return moneyErrorResponse(c, err)
	}
	if !owned {
		return c.JSON(404, "goal not found")
	}
	changes, err := s.holdingTargets(goalID, targets)
	if err != nil {
		return moneyErrorResponse(c, err)
	}
	if len(changes) > 0 {
		confirm, err := s.setAside(userID, goalID, changes, "adjustment", req.Force)
		if err != nil {
			return moneyErrorResponse(c, err)
		}
		if confirm != nil {
			return c.JSON(200, confirm)
		}
	}
	return s.respondGoal(c, userID, goalID)
}

// CompleteGoal - POST /users/me/goals/:id/complete - wrapped in
// requireAuth. Marks a goal as done (the thing was bought/paid for),
// releasing what it set aside - see the account_set_aside view.
func (s *Service) CompleteGoal(c *echo.Context) error {
	return s.setCompleted(c, true)
}

// ReopenGoal - DELETE /users/me/goals/:id/complete - wrapped in
// requireAuth. The reverse of CompleteGoal: its money counts as set aside
// again.
func (s *Service) ReopenGoal(c *echo.Context) error {
	return s.setCompleted(c, false)
}

func (s *Service) setCompleted(c *echo.Context, completed bool) error {
	userID := auth.UserIDFromContext(c)
	goalID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid goal id")
	}
	query := "UPDATE goals SET completed_at=now() WHERE id=$1 AND user_id=$2 AND completed_at IS NULL"
	if !completed {
		query = "UPDATE goals SET completed_at=NULL WHERE id=$1 AND user_id=$2 AND completed_at IS NOT NULL"
	}
	res, err := s.DB.Exec(query, goalID, userID)
	if err != nil {
		log.Println("Error completing goal:", err)
		return c.JSON(500, "internal server error")
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return c.JSON(404, "goal not found")
	}
	return s.respondGoal(c, userID, goalID)
}
