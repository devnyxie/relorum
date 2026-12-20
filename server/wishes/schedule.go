package wishes

// A wish's recurring auto-save (wish_schedules) sets money aside on one
// account each month. There's no job runner in this codebase, so due
// schedules are materialized into real ledger rows on read
// (materializeDueSchedules), the same way an item's due date is derived on
// read rather than advanced by a job.

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// materializeDueSchedules turns any active schedule whose day has arrived
// this month - and hasn't fired yet - into a real 'scheduled' deposit on its
// account, then stamps last_fired_month so it never fires twice. A schedule
// whose day hasn't arrived yet only shows up as NextContribution.
func (s *Service) materializeDueSchedules(ctx context.Context, userID uuid.UUID) error {
	now := time.Now().In(user.Location(s.DB, userID))
	monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location())

	sn, err := s.snapshot(ctx, userID)
	if err != nil {
		return err
	}

	tx, err := s.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	rows, err := tx.Query(
		`SELECT gs.wish_id, gs.account_id, a.currency, gs.amount, gs.mode, gs.day_of_month, p.amount, g.target_date
		 FROM wish_schedules gs
		 JOIN wishes g ON g.id = gs.wish_id
		 JOIN accounts a ON a.id = gs.account_id
		 LEFT JOIN wish_price_now p ON p.wish_id = g.id
		 WHERE g.user_id=$1 AND gs.active AND NOT EXISTS (SELECT 1 FROM wish_outcomes o WHERE o.wish_id = g.id)
		   AND gs.day_of_month <= $2
		   AND (gs.last_fired_month IS NULL OR gs.last_fired_month < $3)
		 FOR UPDATE OF gs`,
		userID, now.Day(), monthStart,
	)
	if err != nil {
		return err
	}
	var pending []dueSchedule
	for rows.Next() {
		var d dueSchedule
		if err := rows.Scan(&d.wishID, &d.accountID, &d.accountCurrency, &d.amount, &d.mode, &d.dayOfMonth, &d.target, &d.targetDate); err != nil {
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
		// date, already met, or no rate to the account's currency) is left
		// alone entirely - last_fired_month untouched - so it fires as soon
		// as that changes instead of having missed its chance for the month.
		amount, ok := sn.scheduleAmount(d.wishID, d.accountCurrency, d.mode, d.amount, d.target, d.targetDate, now)
		if !ok {
			continue
		}
		occurredAt := time.Date(now.Year(), now.Month(), d.dayOfMonth, 0, 0, 0, 0, now.Location())
		if _, err := tx.Exec(
			`INSERT INTO wish_contributions (wish_id, account_id, amount, occurred_at, source) VALUES ($1,$2,$3,$4,'scheduled')`,
			d.wishID, d.accountID, amount, occurredAt,
		); err != nil {
			return err
		}
		if _, err := tx.Exec(`UPDATE wish_schedules SET last_fired_month=$1 WHERE wish_id=$2`, monthStart, d.wishID); err != nil {
			return err
		}
	}
	return tx.Commit()
}

type dueSchedule struct {
	wishID          uuid.UUID
	accountID       uuid.UUID
	accountCurrency string
	amount          sql.NullFloat64
	mode            string
	dayOfMonth      int
	target          sql.NullFloat64
	targetDate      sql.NullTime
}

// scheduleAmount is what a schedule sets aside now, in its account's
// currency: a fixed amount as stored (already in it), an auto one converted
// from the wish's currency at today's rate.
func (sn *snapshot) scheduleAmount(wishID uuid.UUID, accountCurrency, mode string, stored, target sql.NullFloat64, targetDate sql.NullTime, now time.Time) (float64, bool) {
	amount, ok := resolveScheduleAmount(mode, stored, target, targetDate, sn.progress(wishID), now)
	if !ok || mode != "auto" {
		return amount, ok
	}
	converted, ok := sn.convert(amount, sn.wishCurrency[wishID], accountCurrency)
	return roundCents(converted), ok && converted > 0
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
// (target - progress) / monthsRemaining, in the wish's currency,
// recalculated live every time this is called rather than pinned once at
// wish creation - a deposit or a missed month changes what's still needed,
// so the suggestion adapts instead of drifting.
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
// wish_schedules_mode_chk allows - "off" is the row's absence, not a third
// enum value (see 00026_goal_schedule_mode.sql).
func IsValidScheduleMode(v string) bool {
	return v == "fixed" || v == "auto"
}

// resolveScheduleAmount is the amount a schedule should deposit right now:
// the stored fixed number for "fixed" mode, or the live
// suggestedMonthlyPace for "auto" - never a stale number, since a deposit
// or an approaching date changes what's still needed. ok is false when
// "auto" has nothing to compute from (no target/date, or the target's
// already met) - the caller treats the schedule as inert until that changes.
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

// settleAutoSchedule runs before a wish loses its target or date, inside
// that update's transaction. An automatic auto-save works its amount out
// from both, so it keeps saving what it was about to as a fixed amount, or
// turns off when that was nothing.
func (s *Service) settleAutoSchedule(ctx context.Context, tx *sql.Tx, userID, wishID uuid.UUID) error {
	var d dueSchedule
	err := tx.QueryRow(
		`SELECT a.currency, gs.amount, gs.mode, p.amount, g.target_date
		 FROM wish_schedules gs
		 JOIN wishes g ON g.id = gs.wish_id
		 JOIN accounts a ON a.id = gs.account_id
		 LEFT JOIN wish_price_now p ON p.wish_id = g.id
		 WHERE gs.wish_id=$1 AND g.user_id=$2 AND gs.mode='auto'
		 FOR UPDATE OF gs`,
		wishID, userID,
	).Scan(&d.accountCurrency, &d.amount, &d.mode, &d.target, &d.targetDate)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	sn, err := s.snapshot(ctx, userID)
	if err != nil {
		return err
	}
	now := time.Now().In(user.Location(s.DB, userID))
	if amount, ok := sn.scheduleAmount(wishID, d.accountCurrency, d.mode, d.amount, d.target, d.targetDate, now); ok {
		_, err = tx.Exec(`UPDATE wish_schedules SET mode='fixed', amount=$2 WHERE wish_id=$1`, wishID, amount)
	} else {
		_, err = tx.Exec(`UPDATE wish_schedules SET active=false WHERE wish_id=$1`, wishID)
	}
	return err
}

type setScheduleRequest struct {
	Mode string `json:"mode"`
	// Amount is in the account's currency.
	Amount     float64 `json:"amount"`
	DayOfMonth int     `json:"dayOfMonth"`
	Active     bool    `json:"active"`
	AccountID  string  `json:"accountId"`
}

// SetSchedule - PUT /users/me/wishes/:id/schedule - wrapped in
// requireAuth. Upserts the wish's one recurring auto-save schedule; see
// lastFiredAfterWrite for why a write never backdates a deposit.
func (s *Service) SetSchedule(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	wishID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid wish id")
	}
	var req setScheduleRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(400, "invalid request body")
	}
	if !IsValidScheduleMode(req.Mode) {
		return c.JSON(400, "invalid schedule mode")
	}
	// "auto" derives its amount live (resolveScheduleAmount) every time
	// the wish is read - nothing to validate or store here.
	if req.Mode == "fixed" && req.Amount <= 0 {
		return c.JSON(400, "amount must be positive")
	}
	if req.DayOfMonth < 1 || req.DayOfMonth > 28 {
		return c.JSON(400, "day of month must be between 1 and 28")
	}
	accountID, err := uuid.Parse(req.AccountID)
	if err != nil {
		return c.JSON(400, errAccount.Error())
	}
	if _, err := countedAccount(s.DB, userID, accountID); err != nil {
		return moneyErrorResponse(c, err)
	}
	var target sql.NullFloat64
	var targetDate sql.NullTime
	if err := s.DB.QueryRow(
		`SELECT p.amount, w.target_date FROM wishes w LEFT JOIN wish_price_now p ON p.wish_id = w.id WHERE w.id=$1 AND w.user_id=$2`,
		wishID, userID,
	).Scan(&target, &targetDate); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return c.JSON(404, "wish not found")
		}
		log.Println("Error loading wish:", err)
		return c.JSON(500, "internal server error")
	}
	if req.Mode == "auto" && (!target.Valid || !targetDate.Valid) {
		return c.JSON(400, "automatic auto-save needs a price and a date")
	}
	var amountParam any
	if req.Mode == "fixed" {
		amountParam = req.Amount
	}
	var existing sql.NullTime
	err = s.DB.QueryRow("SELECT last_fired_month FROM wish_schedules WHERE wish_id=$1", wishID).Scan(&existing)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		log.Println("Error reading auto-save:", err)
		return c.JSON(500, "internal server error")
	}
	lastFired := lastFiredAfterWrite(existing, req.DayOfMonth, time.Now().In(user.Location(s.DB, userID)))
	if _, err := s.DB.Exec(
		`INSERT INTO wish_schedules (wish_id, account_id, amount, mode, day_of_month, active, last_fired_month)
		 VALUES ($1,$2,$3,$4,$5,$6,$7)
		 ON CONFLICT (wish_id) DO UPDATE SET account_id=$2, amount=$3, mode=$4, day_of_month=$5, active=$6, last_fired_month=$7`,
		wishID, accountID, amountParam, req.Mode, req.DayOfMonth, req.Active, lastFired,
	); err != nil {
		log.Println("Error setting auto-save:", err)
		return c.JSON(500, "internal server error")
	}
	return s.respond(c, userID, wishID)
}

// PauseSchedule - POST /users/me/wishes/:id/schedule/pause - wrapped in
// requireAuth. Turns auto-save off but keeps the schedule row, so it
// remembers which month it already saved for when it is turned back on.
func (s *Service) PauseSchedule(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	wishID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid wish id")
	}
	if _, err := s.DB.Exec(
		`UPDATE wish_schedules SET active=false WHERE wish_id=$1 AND wish_id IN (SELECT id FROM wishes WHERE user_id=$2)`,
		wishID, userID,
	); err != nil {
		log.Println("Error pausing auto-save:", err)
		return c.JSON(500, "internal server error")
	}
	return s.respond(c, userID, wishID)
}
