package items

import (
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
)

// CadenceRow is a subscription/obligation item: a fixed interval, a price,
// one due date. LastPaid and NextDue are derived in tracked_items_full (see
// 00059_derived_due_dates.sql), the one place that says when an item is due.
type CadenceRow struct {
	Core
	Type         string
	IntervalDays int
	LastPaid     sql.NullTime
	NextDue      time.Time
}

// LoadOwnedCadence loads a subscription/obligation item's full row, scoped
// to userID. Returns ErrWrongType if the item isn't subscription/obligation.
func LoadOwnedCadence(q Querier, userID, itemID uuid.UUID) (*CadenceRow, error) {
	var r CadenceRow
	var intervalDays sql.NullInt64
	var nextDue sql.NullTime
	err := q.QueryRow(
		`SELECT ti.id, ti.name, ti.type, ti.page, ti.price,
		        ti.cadence_interval_days, ti.cadence_last_logged, ti.cadence_next_due
		 FROM tracked_items_full ti
		 WHERE ti.id=$1 AND ti.user_id=$2`,
		itemID, userID,
	).Scan(&r.ID, &r.Name, &r.Type, &r.Page, &r.Price,
		&intervalDays, &r.LastPaid, &nextDue)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if !IsCadenceType(r.Type) {
		return nil, ErrWrongType
	}
	r.IntervalDays = int(intervalDays.Int64)
	r.NextDue = nextDue.Time
	return &r, nil
}

// OnceCycleError is returned by CadenceLogEvent when a subscription/
// obligation's next cycle isn't due yet.
type OnceCycleError struct {
	NotDueUntil time.Time
}

func (e *OnceCycleError) Error() string {
	return fmt.Sprintf(
		"next payment isn't due until %s - edit the last entry instead if it needs correcting",
		e.NotDueUntil.Format("Jan 2, 2006"),
	)
}

// CadenceCreate inserts a new subscription/obligation item first due on
// anchorDate. A past date means it's overdue: nothing is recorded as paid.
func CadenceCreate(q Querier, userID uuid.UUID, itemType, name, currency string, page sql.NullString, price *float64, intervalDays int, anchorDate time.Time, planningVisibility string) (uuid.UUID, error) {
	itemID, err := uuid.NewRandom()
	if err != nil {
		return uuid.Nil, err
	}
	if _, err := q.Exec(
		`INSERT INTO tracked_items (id, user_id, name, type, page, price, created_at, planning_visibility, currency)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
		itemID, userID, name, itemType, page, price, time.Now().UTC(), planningVisibility, currency,
	); err != nil {
		return uuid.Nil, err
	}
	if _, err := q.Exec(
		`INSERT INTO item_cadence_schedules (item_id, interval_days, anchor_date) VALUES ($1,$2,$3)`,
		itemID, intervalDays, anchorDate,
	); err != nil {
		return uuid.Nil, err
	}
	return itemID, nil
}

// ErrNextFromPayments: once something is paid, the next date is counted from it.
var ErrNextFromPayments = errors.New("the next date is counted from the last payment - correct that instead")

// CadenceSchedule is what the user changes about when an item repeats; nil
// leaves it unchanged. FirstDue holds only until the first payment.
type CadenceSchedule struct {
	IntervalDays *int
	FirstDue     *time.Time
}

// CadenceUpdate edits a subscription/obligation. A changed interval is the
// user's from then on: charges no longer move it. price is required unless
// the item follows bank charges (see editablePrice).
func CadenceUpdate(q Querier, userID, itemID uuid.UUID, name string, page sql.NullString, price *float64, schedule CadenceSchedule, planningVisibility string) error {
	row, err := LoadOwnedCadence(q, userID, itemID)
	if err != nil {
		return err
	}
	newInterval := row.IntervalDays
	if schedule.IntervalDays != nil {
		if *schedule.IntervalDays <= 0 {
			return ErrIntervalDaysRequired
		}
		newInterval = *schedule.IntervalDays
	}
	if schedule.FirstDue != nil && row.LastPaid.Valid {
		return ErrNextFromPayments
	}
	price, err = editablePrice(q, itemID, row.Price, price, true)
	if err != nil {
		return err
	}

	res, err := q.Exec(
		`UPDATE tracked_items SET name=$1, page=$2, price=$3, planning_visibility=$4 WHERE id=$5 AND user_id=$6`,
		name, page, price, planningVisibility, itemID, userID,
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	_, err = q.Exec(
		`UPDATE item_cadence_schedules SET interval_set = interval_set OR interval_days <> $1,
		        interval_days = $1, anchor_date = COALESCE($2, anchor_date) WHERE item_id=$3`,
		newInterval, schedule.FirstDue, itemID,
	)
	return err
}

// CadenceLogEvent appends a real cadence event (renewal/payment), which
// moves the derived due date along. today is the caller's own already-computed "now",
// passed in so this package never needs to know about the users table.
//
// Applies the once-per-cycle guard to both subscription AND obligation -
// both are the identical fixed-cadence shape, so both must be blocked
// from a second log before the next cycle is due. A past bug only checked
// "subscription", letting an obligation like Rent be logged as paid any
// number of times before its due date; fixed by centralizing the rule
// here instead of a stray type check inside a handler.
func CadenceLogEvent(q Querier, userID, itemID uuid.UUID, occurredAt time.Time, price *float64, notes sql.NullString, today time.Time) (uuid.UUID, error) {
	row, err := LoadOwnedCadence(q, userID, itemID)
	if err != nil {
		return uuid.Nil, err
	}
	if err := ensureExpected(q, itemID, occurredAt); err != nil {
		return uuid.Nil, err
	}

	if row.LastPaid.Valid && today.Before(row.NextDue) {
		return uuid.Nil, &OnceCycleError{NotDueUntil: row.NextDue}
	}
	return InsertEvent(q, itemID, occurredAt, EventKindForType(row.Type), price, notes)
}

// CadenceUpdateEvent corrects an already-logged cadence event's
// date/price/notes.
func CadenceUpdateEvent(q Querier, userID, itemID, eventID uuid.UUID, occurredAt time.Time, price *float64, notes sql.NullString) error {
	if _, err := LoadOwnedCadence(q, userID, itemID); err != nil {
		return err
	}
	res, err := q.Exec(
		`UPDATE item_events SET occurred_at=$1, price=$2, notes=$3 WHERE id=$4 AND item_id=$5`,
		occurredAt, price, notes, eventID, itemID,
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrEventNotFound
	}
	return nil
}

// CadenceDeleteEvent removes a logged cadence event. With none left the
// item is due on its anchor date again.
func CadenceDeleteEvent(q Querier, userID, itemID, eventID uuid.UUID) error {
	if _, err := LoadOwnedCadence(q, userID, itemID); err != nil {
		return err
	}
	return DeleteEventRow(q, itemID, eventID)
}
