package items

import (
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
)

// An item's lifecycle, derived from its endings (see 00068_item_endings.sql)
// and today - never stored.
const (
	// Nothing ends it, or what's still due comes before its end.
	LifecycleActive = "active"
	// Nothing more is due, but it's in effect until its end: a cancelled
	// subscription's paid period, the stock left after the last purchase.
	LifecycleEnding = "ending"
	// Out for now, back on a set day.
	LifecyclePaused = "paused"
	// Over, history kept.
	LifecycleEnded = "ended"
)

var (
	ErrAlreadyEnding   = errors.New("this item already has an end - change that one instead")
	ErrNotEnding       = errors.New("this item has no end to change")
	ErrResumeBeforeEnd = errors.New("it can only resume after its last day")
	ErrEnded           = errors.New("this item has ended - resume it first")
	ErrPaidOffType     = errors.New("only a bill can be paid off")
	ErrCancelledType   = errors.New("only a subscription can be cancelled")
	ErrOverlap         = errors.New("this overlaps another time it was out")
)

// Ending is one stretch an item is out: from EndsOn, its last day in
// effect, until ResumesOn (nil: for good). CancelledOn marks a subscription
// cancelled with its provider: nothing more is due from then on. PaidOff
// marks a bill that ran its course. Open is whether it's still ahead or in
// effect today, rather than history.
type Ending struct {
	ID          uuid.UUID `json:"id"`
	EndsOn      string    `json:"endsOn"`
	ResumesOn   *string   `json:"resumesOn,omitempty"`
	CancelledOn *string   `json:"cancelledOn,omitempty"`
	PaidOff     bool      `json:"paidOff"`
	Notes       *string   `json:"notes,omitempty"`
	Open        bool      `json:"open"`
	// lastDue is the last day anything can still fall due (see
	// ending_last_due).
	lastDue string
}

// EndingInput is what the user says about an end.
type EndingInput struct {
	EndsOn      time.Time
	ResumesOn   *time.Time
	CancelledOn *time.Time
	PaidOff     bool
	Notes       sql.NullString
}

func isoDay(t time.Time) string { return t.UTC().Format("2006-01-02") }

// openEnding is the one ending not yet behind today, if any. endings are
// newest first, and stretches never overlap, so it's the first.
func openEnding(endings []Ending) *Ending {
	if len(endings) > 0 && endings[0].Open {
		return &endings[0]
	}
	return nil
}

// lifecycle reads the item's state. next is its due date already moved by
// its endings (see due_after_endings): nil when nothing more is due, the
// day it resumes when it's out until then.
func lifecycle(endings []Ending, next *string, today time.Time) string {
	open := openEnding(endings)
	if open == nil {
		return LifecycleActive
	}
	if open.CancelledOn == nil && next != nil && (open.ResumesOn == nil || *next < *open.ResumesOn) {
		return LifecycleActive
	}
	if isoDay(today) <= open.EndsOn {
		return LifecycleEnding
	}
	if open.ResumesOn != nil {
		return LifecyclePaused
	}
	return LifecycleEnded
}

// chargeAfterEnd finds the latest bank charge dated in an open ending's
// stretch: either the user resumed it, or a charge they didn't expect.
func chargeAfterEnd(history []HistoryEvent, open *Ending) *uuid.UUID {
	if open == nil {
		return nil
	}
	for _, e := range history {
		if e.FromBank && e.Date > open.lastDue && (open.ResumesOn == nil || e.Date < *open.ResumesOn) {
			id := e.ID
			return &id
		}
	}
	return nil
}

func validateEnding(itemType string, in EndingInput) error {
	if in.PaidOff && itemType != "obligation" {
		return ErrPaidOffType
	}
	if in.CancelledOn != nil && itemType != "subscription" {
		return ErrCancelledType
	}
	if in.ResumesOn != nil && !in.ResumesOn.After(in.EndsOn) {
		return ErrResumeBeforeEnd
	}
	return nil
}

// openEndingID is the item's ending still ahead or in effect on today.
func openEndingID(q Querier, itemID uuid.UUID, today time.Time) (uuid.UUID, error) {
	var id uuid.UUID
	err := q.QueryRow(
		`SELECT id FROM item_endings WHERE item_id=$1 AND (resumes_on IS NULL OR resumes_on > $2)
		 ORDER BY ends_on DESC LIMIT 1`,
		itemID, today,
	).Scan(&id)
	if err == sql.ErrNoRows {
		return uuid.Nil, ErrNotEnding
	}
	return id, err
}

// overlapErr turns the schema's refusal of overlapping stretches into
// ErrOverlap.
func overlapErr(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23P01" {
		return ErrOverlap
	}
	return err
}

// End records that the item ends (or ended) - any type.
func End(q Querier, userID, itemID uuid.UUID, in EndingInput, today time.Time) error {
	row, err := LoadOwned(q, userID, itemID)
	if err != nil {
		return err
	}
	if err := validateEnding(row.Type, in); err != nil {
		return err
	}
	if _, err := openEndingID(q, itemID, today); err == nil {
		return ErrAlreadyEnding
	} else if !errors.Is(err, ErrNotEnding) {
		return err
	}
	_, err = q.Exec(
		`INSERT INTO item_endings (item_id, item_type, ends_on, resumes_on, cancelled_on, paid_off, notes)
		 VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		itemID, row.Type, in.EndsOn, in.ResumesOn, in.CancelledOn, in.PaidOff, in.Notes,
	)
	return overlapErr(err)
}

// ChangeEnding rewrites the open ending: a loan's last payment moved, a
// pause stretched.
func ChangeEnding(q Querier, userID, itemID uuid.UUID, in EndingInput, today time.Time) error {
	row, err := LoadOwned(q, userID, itemID)
	if err != nil {
		return err
	}
	if err := validateEnding(row.Type, in); err != nil {
		return err
	}
	id, err := openEndingID(q, itemID, today)
	if err != nil {
		return err
	}
	_, err = q.Exec(
		`UPDATE item_endings SET ends_on=$2, resumes_on=$3, cancelled_on=$4, paid_off=$5, notes=$6 WHERE id=$1`,
		id, in.EndsOn, in.ResumesOn, in.CancelledOn, in.PaidOff, in.Notes,
	)
	return overlapErr(err)
}

// RemoveEnding takes off an end set by mistake, as if it never was.
func RemoveEnding(q Querier, userID, itemID uuid.UUID, today time.Time) error {
	if _, err := LoadOwned(q, userID, itemID); err != nil {
		return err
	}
	id, err := openEndingID(q, itemID, today)
	if err != nil {
		return err
	}
	_, err = q.Exec(`DELETE FROM item_endings WHERE id=$1`, id)
	return err
}

// Resume brings an ended item back on the given day; the break stays in its
// history. A manually tracked subscription logs that day's renewal, since
// signing up again is paying; a bank-fed one waits for the charge, which
// would otherwise count twice. Other kinds are simply due again from then.
func Resume(q Querier, userID, itemID uuid.UUID, on, today time.Time) error {
	row, err := LoadOwned(q, userID, itemID)
	if err != nil {
		return err
	}
	id, err := openEndingID(q, itemID, today)
	if err != nil {
		return err
	}
	var endsOn time.Time
	if err := q.QueryRow(`SELECT ends_on FROM item_endings WHERE id=$1`, id).Scan(&endsOn); err != nil {
		return err
	}
	if !on.After(endsOn) {
		return ErrResumeBeforeEnd
	}
	if _, err := q.Exec(`UPDATE item_endings SET resumes_on=$2 WHERE id=$1`, id, on); err != nil {
		return overlapErr(err)
	}
	if row.Type != "subscription" {
		return nil
	}
	var bankFed bool
	if err := q.QueryRow(`SELECT EXISTS(SELECT 1 FROM item_rules WHERE item_id=$1)`, itemID).Scan(&bankFed); err != nil {
		return err
	}
	if bankFed {
		return nil
	}
	cadence, err := LoadOwnedCadence(q, userID, itemID)
	if err != nil {
		return err
	}
	_, err = InsertEvent(q, itemID, on, EventKindForType(row.Type), NullFloatPtr(cadence.Price), sql.NullString{})
	return err
}

// ensureExpected refuses a payment or purchase logged by hand on a day the
// item is out: resume it first.
func ensureExpected(q Querier, itemID uuid.UUID, on time.Time) error {
	var out bool
	err := q.QueryRow(
		`SELECT EXISTS(SELECT 1 FROM item_endings WHERE item_id=$1
		   AND $2::date > ending_last_due(item_id, ends_on, paid_off) AND (resumes_on IS NULL OR $2::date < resumes_on))`,
		itemID, on,
	).Scan(&out)
	if err != nil {
		return err
	}
	if out {
		return ErrEnded
	}
	return nil
}

func loadEndings(q Querier, placeholders string, idArgs []any, today time.Time) (map[uuid.UUID][]Ending, error) {
	rows, err := q.Query(
		fmt.Sprintf(`SELECT item_id, id, ends_on, resumes_on, cancelled_on, paid_off, notes,
		        ending_last_due(item_id, ends_on, paid_off)
		 FROM item_endings WHERE item_id IN (%s)
		 ORDER BY ends_on DESC`, placeholders),
		idArgs...,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[uuid.UUID][]Ending{}
	for rows.Next() {
		var itemID uuid.UUID
		var e Ending
		var endsOn, lastDue time.Time
		var resumesOn, cancelledOn sql.NullTime
		var notes sql.NullString
		if err := rows.Scan(&itemID, &e.ID, &endsOn, &resumesOn, &cancelledOn, &e.PaidOff, &notes, &lastDue); err != nil {
			return nil, err
		}
		e.EndsOn = isoDay(endsOn)
		e.lastDue = isoDay(lastDue)
		e.ResumesOn = isoDatePtr(resumesOn)
		e.CancelledOn = isoDatePtr(cancelledOn)
		e.Notes = NullStringPtr(notes)
		e.Open = !resumesOn.Valid || resumesOn.Time.After(today)
		out[itemID] = append(out[itemID], e)
	}
	return out, rows.Err()
}
