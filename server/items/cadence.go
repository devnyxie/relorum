package items

import (
	"database/sql"
	"fmt"
	"time"

	"github.com/google/uuid"
)

// CadenceRow is a subscription/obligation item: a fixed interval, a price,
// one due date. See server/db/migrations/00004_tracked_items.sql's
// item_cadence_schedules table.
type CadenceRow struct {
	Core
	Type          string
	IntervalDays  int
	LastLogged    time.Time
	PredictedNext time.Time
}

// LoadOwnedCadence loads a subscription/obligation item's full row, scoped
// to userID. Returns ErrBankLinked if the item is bank-linked (its cadence
// comes from the linked series instead, see EnrichItems - item_cadence_schedules
// has no row at all for it) and ErrWrongType if the item isn't
// subscription/obligation.
func LoadOwnedCadence(q Querier, userID, itemID uuid.UUID) (*CadenceRow, error) {
	var r CadenceRow
	var intervalDays sql.NullInt64
	var lastLogged, predictedNext sql.NullTime
	err := q.QueryRow(
		`SELECT ti.id, ti.name, ti.type, ti.category, ti.notes, ti.price, ti.series_id,
		        cs.interval_days, cs.last_logged, cs.predicted_next
		 FROM tracked_items ti LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
		 WHERE ti.id=$1 AND ti.user_id=$2`,
		itemID, userID,
	).Scan(&r.ID, &r.Name, &r.Type, &r.Category, &r.Notes, &r.Price, &r.SeriesID,
		&intervalDays, &lastLogged, &predictedNext)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if !IsCadenceType(r.Type) {
		return nil, ErrWrongType
	}
	if err := r.RequireNotBankLinked(); err != nil {
		return nil, err
	}
	r.IntervalDays = int(intervalDays.Int64)
	r.LastLogged = lastLogged.Time
	r.PredictedNext = predictedNext.Time
	return &r, nil
}

// RollForward advances next by intervalDays (repeatedly, if several cycles
// have been missed) until it's on or after today - a fixed-cadence "next
// occurrence" date should never sit in the past, whether from a stale
// unlogged renewal or a past-dated anchor entered at creation.
func RollForward(next time.Time, intervalDays int, today time.Time) time.Time {
	for next.Before(today) {
		next = next.AddDate(0, 0, intervalDays)
	}
	return next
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

// RecomputeCadenceStats re-derives last_logged/predicted_next from
// whatever item_events remain after a log/edit/delete of a cadence event.
func RecomputeCadenceStats(q Querier, itemID uuid.UUID, intervalDays int, today time.Time) error {
	var lastLogged sql.NullTime
	if err := q.QueryRow(`SELECT MAX(occurred_at) FROM item_events WHERE item_id=$1`, itemID).Scan(&lastLogged); err != nil {
		return err
	}
	if !lastLogged.Valid {
		// Only reachable if the "last remaining event" guard is ever
		// bypassed - nothing to recompute from.
		return nil
	}
	predictedNext := RollForward(lastLogged.Time.AddDate(0, 0, intervalDays), intervalDays, today)
	_, err := q.Exec(
		`UPDATE item_cadence_schedules SET last_logged=$1, predicted_next=$2 WHERE item_id=$3`,
		lastLogged.Time, predictedNext, itemID,
	)
	return err
}

// CadenceCreate inserts a new subscription/obligation item. anchorDate's
// meaning depends on whether it's in the past: a today-or-future anchor is
// forward-looking (nothing has happened yet - the anchor becomes
// predictedNext directly, no event is fabricated); a past anchor describes
// something that already happened, seeding a real item_events row with
// predictedNext rolled forward from it.
func CadenceCreate(q Querier, userID uuid.UUID, itemType, name, category string, notes sql.NullString, price *float64, intervalDays int, anchorDate, today time.Time) (uuid.UUID, error) {
	forwardLooking := !anchorDate.Before(today)

	var lastLogged, predictedNext time.Time
	if forwardLooking {
		predictedNext = anchorDate
		lastLogged = anchorDate.AddDate(0, 0, -intervalDays)
	} else {
		lastLogged = anchorDate
		predictedNext = RollForward(anchorDate.AddDate(0, 0, intervalDays), intervalDays, today)
	}

	itemID, err := uuid.NewRandom()
	if err != nil {
		return uuid.Nil, err
	}
	if _, err := q.Exec(
		`INSERT INTO tracked_items (id, user_id, name, type, category, notes, price, created_at)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
		itemID, userID, name, itemType, category, notes, price, time.Now().UTC(),
	); err != nil {
		return uuid.Nil, err
	}
	if _, err := q.Exec(
		`INSERT INTO item_cadence_schedules (item_id, interval_days, last_logged, predicted_next) VALUES ($1,$2,$3,$4)`,
		itemID, intervalDays, lastLogged, predictedNext,
	); err != nil {
		return uuid.Nil, err
	}
	if !forwardLooking {
		if _, err := InsertEvent(q, itemID, anchorDate, EventKindForType(itemType), price, sql.NullString{}); err != nil {
			return uuid.Nil, err
		}
	}
	return itemID, nil
}

// CadenceUpdate edits a manually-tracked subscription/obligation's
// name/category/notes/price/interval, recomputing predictedNext
// unconditionally (a no-op when the interval didn't change). intervalDays
// is optional: nil means "leave the current interval unchanged" (a partial
// PATCH). Price is required regardless - the edit form always shows and
// sends it for these types, so nil genuinely means "cleared to no price,"
// which isn't allowed here.
func CadenceUpdate(q Querier, userID, itemID uuid.UUID, name, category string, notes sql.NullString, price *float64, intervalDays *int, today time.Time) error {
	row, err := LoadOwnedCadence(q, userID, itemID)
	if err != nil {
		return err
	}
	newInterval := row.IntervalDays
	if intervalDays != nil {
		if *intervalDays <= 0 {
			return ErrIntervalDaysRequired
		}
		newInterval = *intervalDays
	}
	if price == nil {
		return ErrPriceRequired
	}
	predictedNext := RollForward(row.LastLogged.AddDate(0, 0, newInterval), newInterval, today)

	res, err := q.Exec(
		`UPDATE tracked_items SET name=$1, category=$2, notes=$3, price=$4 WHERE id=$5 AND user_id=$6`,
		name, category, notes, price, itemID, userID,
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	_, err = q.Exec(
		`UPDATE item_cadence_schedules SET interval_days=$1, predicted_next=$2 WHERE item_id=$3`,
		newInterval, predictedNext, itemID,
	)
	return err
}

// CadenceLogEvent appends a real cadence event (renewal/payment) and
// advances the schedule. today is the caller's own already-computed "now"
// (see the server's per-user timezone logic), passed in rather than looked
// up here, so this package never needs to know about the users table.
//
// Applies the once-per-cycle guard to both subscription AND obligation -
// both are the identical fixed-cadence shape (one due date, bank-payment-
// like), so both should be blocked from a second log before the next cycle
// is due. Previously this only checked "subscription", so an obligation
// like Rent could be logged as paid any number of times before its due
// date with no guard at all - fixed here, now that the rule lives in one
// place instead of a stray `itemType == "subscription"` inside a handler.
func CadenceLogEvent(q Querier, userID, itemID uuid.UUID, occurredAt time.Time, price *float64, notes sql.NullString, today time.Time) (uuid.UUID, error) {
	row, err := LoadOwnedCadence(q, userID, itemID)
	if err != nil {
		return uuid.Nil, err
	}

	eventCount, err := CountEvents(q, itemID)
	if err != nil {
		return uuid.Nil, err
	}
	if eventCount > 0 && today.Before(row.PredictedNext) {
		return uuid.Nil, &OnceCycleError{NotDueUntil: row.PredictedNext}
	}

	eventID, err := InsertEvent(q, itemID, occurredAt, EventKindForType(row.Type), price, notes)
	if err != nil {
		return uuid.Nil, err
	}
	predictedNext := RollForward(occurredAt.AddDate(0, 0, row.IntervalDays), row.IntervalDays, today)
	if _, err := q.Exec(
		`UPDATE item_cadence_schedules SET last_logged=$1, predicted_next=$2 WHERE item_id=$3`,
		occurredAt, predictedNext, itemID,
	); err != nil {
		return uuid.Nil, err
	}
	return eventID, nil
}

// CadenceUpdateEvent corrects an already-logged cadence event's
// date/price/notes and recomputes the schedule from the remaining events.
func CadenceUpdateEvent(q Querier, userID, itemID, eventID uuid.UUID, occurredAt time.Time, price *float64, notes sql.NullString, today time.Time) error {
	row, err := LoadOwnedCadence(q, userID, itemID)
	if err != nil {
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
	return RecomputeCadenceStats(q, itemID, row.IntervalDays, today)
}

// CadenceDeleteEvent removes a logged cadence event and recomputes the
// schedule from what remains. Refuses to delete an item's only remaining
// history entry - delete the whole item instead.
func CadenceDeleteEvent(q Querier, userID, itemID, eventID uuid.UUID, today time.Time) error {
	row, err := LoadOwnedCadence(q, userID, itemID)
	if err != nil {
		return err
	}
	eventCount, err := CountEvents(q, itemID)
	if err != nil {
		return err
	}
	if eventCount <= 1 {
		return ErrLastEvent
	}
	if err := DeleteEventRow(q, itemID, eventID); err != nil {
		return err
	}
	return RecomputeCadenceStats(q, itemID, row.IntervalDays, today)
}
