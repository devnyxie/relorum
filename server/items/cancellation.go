package items

import (
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
)

// A subscription's lifecycle, derived from its open cancellation (see
// 00052_subscription_cancellations.sql) and today - never stored.
const (
	LifecycleActive   = "active"
	LifecycleEnding   = "ending"
	LifecycleInactive = "inactive"
)

var ErrAlreadyCancelled = errors.New("this subscription is already marked as cancelled")
var ErrNotCancelled = errors.New("this subscription isn't marked as cancelled")
var ErrResubscribedBeforeCancel = errors.New("resubscribing can't come before the cancellation")
var ErrCancelled = errors.New("this subscription is marked as cancelled - resubscribe first")

type Cancellation struct {
	ID             uuid.UUID `json:"id"`
	CancelledOn    string    `json:"cancelledOn"`
	PaidUntil      string    `json:"paidUntil"`
	Notes          *string   `json:"notes,omitempty"`
	ResubscribedOn *string   `json:"resubscribedOn,omitempty"`
}

func (c Cancellation) open() bool { return c.ResubscribedOn == nil }

// lifecycle reads an item's state from its cancellations, newest first.
// paidUntil is the last day paid for, so the item is still ending on it.
func lifecycle(cancellations []Cancellation, today time.Time) (string, *Cancellation) {
	if len(cancellations) == 0 || !cancellations[0].open() {
		return LifecycleActive, nil
	}
	open := &cancellations[0]
	if today.Format("2006-01-02") <= open.PaidUntil {
		return LifecycleEnding, open
	}
	return LifecycleInactive, open
}

// chargeAfterEnd finds the latest bank charge dated after the paid period of
// an open cancellation: either the user resubscribed, or a charge they
// didn't expect.
func chargeAfterEnd(history []HistoryEvent, open *Cancellation) *uuid.UUID {
	if open == nil {
		return nil
	}
	for _, e := range history {
		if e.FromBank && e.Date > open.PaidUntil {
			id := e.ID
			return &id
		}
	}
	return nil
}

func loadSubscription(q Querier, userID, itemID uuid.UUID) error {
	row, err := LoadOwned(q, userID, itemID)
	if err != nil {
		return err
	}
	if row.Type != "subscription" {
		return ErrWrongType
	}
	return nil
}

func hasOpenCancellation(q Querier, itemID uuid.UUID) (bool, error) {
	var open bool
	err := q.QueryRow(
		`SELECT EXISTS(SELECT 1 FROM subscription_cancellations WHERE item_id=$1 AND resubscribed_on IS NULL)`,
		itemID,
	).Scan(&open)
	return open, err
}

// Cancel records that the user cancelled a subscription with its provider.
func Cancel(q Querier, userID, itemID uuid.UUID, cancelledOn, paidUntil time.Time, notes sql.NullString) error {
	if err := loadSubscription(q, userID, itemID); err != nil {
		return err
	}
	open, err := hasOpenCancellation(q, itemID)
	if err != nil {
		return err
	}
	if open {
		return ErrAlreadyCancelled
	}
	_, err = q.Exec(
		`INSERT INTO subscription_cancellations (item_id, cancelled_on, paid_until, notes) VALUES ($1,$2,$3,$4)`,
		itemID, cancelledOn, paidUntil, notes,
	)
	return err
}

// UndoCancel removes a cancellation marked by mistake, as if it never was.
func UndoCancel(q Querier, userID, itemID uuid.UUID) error {
	if err := loadSubscription(q, userID, itemID); err != nil {
		return err
	}
	res, err := q.Exec(`DELETE FROM subscription_cancellations WHERE item_id=$1 AND resubscribed_on IS NULL`, itemID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotCancelled
	}
	return nil
}

// Resubscribe closes the open cancellation on the day the user signed up
// again. A manually tracked subscription logs that day's renewal, since
// signing up is paying; a bank-fed one waits for the charge to arrive, which
// would otherwise be counted twice.
func Resubscribe(q Querier, userID, itemID uuid.UUID, on, today time.Time) error {
	row, err := LoadOwnedCadence(q, userID, itemID)
	if err != nil {
		return err
	}
	if row.Type != "subscription" {
		return ErrWrongType
	}
	var cancelledOn time.Time
	err = q.QueryRow(
		`SELECT cancelled_on FROM subscription_cancellations WHERE item_id=$1 AND resubscribed_on IS NULL`,
		itemID,
	).Scan(&cancelledOn)
	if err == sql.ErrNoRows {
		return ErrNotCancelled
	}
	if err != nil {
		return err
	}
	if on.Before(cancelledOn) {
		return ErrResubscribedBeforeCancel
	}
	if _, err := q.Exec(
		`UPDATE subscription_cancellations SET resubscribed_on=$1 WHERE item_id=$2 AND resubscribed_on IS NULL`,
		on, itemID,
	); err != nil {
		return err
	}

	var bankFed bool
	if err := q.QueryRow(`SELECT EXISTS(SELECT 1 FROM item_rules WHERE item_id=$1)`, itemID).Scan(&bankFed); err != nil {
		return err
	}
	if !bankFed {
		if _, err := InsertEvent(q, itemID, on, EventKindForType(row.Type), NullFloatPtr(row.Price), sql.NullString{}); err != nil {
			return err
		}
	}
	return RecomputeCadenceStats(q, itemID, row.IntervalDays, today)
}

// ensureRenewing refuses a manual renewal on a cancelled subscription: the
// user resubscribes instead, which closes the cancellation.
func ensureRenewing(q Querier, itemID uuid.UUID) error {
	open, err := hasOpenCancellation(q, itemID)
	if err != nil {
		return err
	}
	if open {
		return ErrCancelled
	}
	return nil
}

func loadCancellations(q Querier, placeholders string, idArgs []any) (map[uuid.UUID][]Cancellation, error) {
	rows, err := q.Query(
		fmt.Sprintf(`SELECT item_id, id, cancelled_on, paid_until, notes, resubscribed_on
		 FROM subscription_cancellations WHERE item_id IN (%s)
		 ORDER BY resubscribed_on IS NULL DESC, cancelled_on DESC, created_at DESC`, placeholders),
		idArgs...,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[uuid.UUID][]Cancellation{}
	for rows.Next() {
		var itemID uuid.UUID
		var c Cancellation
		var cancelledOn, paidUntil time.Time
		var notes sql.NullString
		var resubscribedOn sql.NullTime
		if err := rows.Scan(&itemID, &c.ID, &cancelledOn, &paidUntil, &notes, &resubscribedOn); err != nil {
			return nil, err
		}
		c.CancelledOn = cancelledOn.UTC().Format("2006-01-02")
		c.PaidUntil = paidUntil.UTC().Format("2006-01-02")
		c.Notes = NullStringPtr(notes)
		if resubscribedOn.Valid {
			s := resubscribedOn.Time.UTC().Format("2006-01-02")
			c.ResubscribedOn = &s
		}
		out[itemID] = append(out[itemID], c)
	}
	return out, rows.Err()
}
