// Package income is what the user told us about the money they receive:
// each source, when it pays (00061_income_sources.sql) and which recurring
// payments are it. Flexible projects to the next payday from this. Which
// credits are pay is derived on read (flexible.ClaimPay), so a renamed
// payer never needs fixing up here.
package income

import (
	"database/sql"
	"errors"
	"strings"
	"time"

	"github.com/devnyxie/relorum/flexible"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
)

const maxNameLength = 60

var (
	ErrNotFound        = errors.New("income source not found")
	ErrInvalidName     = errors.New("name must be 1 to 60 characters")
	ErrInvalidSchedule = errors.New("invalid pay schedule")
	// ErrInvalidSeries: a recurring payment is at most one income, and
	// must be the user's own money in.
	ErrInvalidSeries = errors.New("a payment is already another income, or isn't money in")
)

// Source is one income as stored and as the API shows it.
type Source struct {
	ID          uuid.UUID             `json:"id"`
	Name        string                `json:"name"`
	Schedule    flexible.ScheduleKind `json:"schedule"`
	DayOfMonth  *int                  `json:"day_of_month"`
	EveryDays   *int                  `json:"every_days"`
	AnchorDate  *string               `json:"anchor_date"`
	WeekendRule flexible.WeekendRule  `json:"weekend_rule"`
	SeriesIDs   []uuid.UUID           `json:"series_ids"`
}

// Querier is satisfied by *sql.DB and *sql.Tx.
type Querier interface {
	QueryRow(query string, args ...any) *sql.Row
	Query(query string, args ...any) (*sql.Rows, error)
	Exec(query string, args ...any) (sql.Result, error)
}

// FlexibleSchedule is s's schedule as the projection reads it.
func (s Source) FlexibleSchedule() flexible.Schedule {
	out := flexible.Schedule{Kind: s.Schedule, Weekend: s.WeekendRule}
	if s.DayOfMonth != nil {
		out.Day = *s.DayOfMonth
	}
	if s.EveryDays != nil {
		out.Every = *s.EveryDays
	}
	if s.AnchorDate != nil {
		out.Anchor, _ = time.Parse(time.DateOnly, *s.AnchorDate)
	}
	return out
}

// fromSchedule fills s's schedule columns from a projection schedule.
func (s *Source) fromSchedule(sch flexible.Schedule) {
	s.Schedule, s.WeekendRule = sch.Kind, sch.Weekend
	if s.WeekendRule == "" {
		s.WeekendRule = flexible.WeekendStays
	}
	s.DayOfMonth, s.EveryDays, s.AnchorDate = nil, nil, nil
	switch sch.Kind {
	case flexible.Monthly:
		day := sch.Day
		s.DayOfMonth = &day
	case flexible.EveryDays:
		every, anchor := sch.Every, sch.Anchor.Format(time.DateOnly)
		s.EveryDays, s.AnchorDate = &every, &anchor
	}
}

// validate normalizes s for storage. The table's checks are the last word;
// this turns the common mistakes into a clear error first.
func (s *Source) validate() error {
	s.Name = strings.Join(strings.Fields(s.Name), " ")
	if s.Name == "" || len([]rune(s.Name)) > maxNameLength {
		return ErrInvalidName
	}
	switch s.WeekendRule {
	case "":
		s.WeekendRule = flexible.WeekendStays
	case flexible.WeekendStays, flexible.WeekendBefore, flexible.WeekendAfter:
	default:
		return ErrInvalidSchedule
	}
	switch s.Schedule {
	case flexible.Monthly:
		if s.DayOfMonth == nil || *s.DayOfMonth < 1 || *s.DayOfMonth > 31 {
			return ErrInvalidSchedule
		}
		s.EveryDays, s.AnchorDate = nil, nil
	case flexible.EveryDays:
		if s.EveryDays == nil || *s.EveryDays < 1 || *s.EveryDays > 366 || s.AnchorDate == nil {
			return ErrInvalidSchedule
		}
		if _, err := time.Parse(time.DateOnly, *s.AnchorDate); err != nil {
			return ErrInvalidSchedule
		}
		s.DayOfMonth = nil
	case flexible.LastWorkingDay, flexible.Irregular:
		s.DayOfMonth, s.EveryDays, s.AnchorDate = nil, nil, nil
	default:
		return ErrInvalidSchedule
	}
	if s.SeriesIDs == nil {
		s.SeriesIDs = []uuid.UUID{}
	}
	return nil
}

// List is the user's income, oldest first.
func List(q Querier, userID uuid.UUID) ([]Source, error) {
	rows, err := q.Query(
		`SELECT s.id, s.name, s.schedule, s.day_of_month, s.every_days, to_char(s.anchor_date, 'YYYY-MM-DD'), s.weekend_rule,
		        COALESCE(string_agg(l.series_id::text, ',' ORDER BY l.series_id), '')
		 FROM income_sources s LEFT JOIN income_source_series l ON l.income_source_id = s.id
		 WHERE s.user_id = $1
		 GROUP BY s.id
		 ORDER BY s.created_at, s.id`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Source{}
	for rows.Next() {
		var s Source
		var day, every sql.NullInt64
		var anchor sql.NullString
		var series string
		if err := rows.Scan(&s.ID, &s.Name, &s.Schedule, &day, &every, &anchor, &s.WeekendRule, &series); err != nil {
			return nil, err
		}
		if day.Valid {
			v := int(day.Int64)
			s.DayOfMonth = &v
		}
		if every.Valid {
			v := int(every.Int64)
			s.EveryDays = &v
		}
		if anchor.Valid {
			s.AnchorDate = &anchor.String
		}
		s.SeriesIDs = []uuid.UUID{}
		for _, id := range strings.FieldsFunc(series, func(r rune) bool { return r == ',' }) {
			s.SeriesIDs = append(s.SeriesIDs, uuid.MustParse(id))
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

// Listed is an income as the settings show it: with the payments that are
// it.
type Listed struct {
	Source
	Payments []Payment `json:"payments"`
}

// ListWithPayments is List with each income's payments.
func ListWithPayments(q Querier, userID uuid.UUID) ([]Listed, error) {
	sources, err := List(q, userID)
	if err != nil {
		return nil, err
	}
	payments, err := linkedPayments(q, userID)
	if err != nil {
		return nil, err
	}
	out := make([]Listed, len(sources))
	for i, s := range sources {
		out[i] = Listed{Source: s, Payments: payments[s.ID]}
		if out[i].Payments == nil {
			out[i].Payments = []Payment{}
		}
	}
	return out, nil
}

// Setup is the user's income as the projection reads it.
func Setup(q Querier, userID uuid.UUID) ([]flexible.Income, error) {
	sources, err := List(q, userID)
	if err != nil {
		return nil, err
	}
	out := make([]flexible.Income, 0, len(sources))
	for _, s := range sources {
		inc := flexible.Income{ID: s.ID.String(), Name: s.Name, Schedule: s.FlexibleSchedule()}
		for _, id := range s.SeriesIDs {
			inc.Series = append(inc.Series, id.String())
		}
		out = append(out, inc)
	}
	return out, nil
}

// Save creates s (zero ID) or replaces the stored one, links included.
func Save(db *sql.DB, userID uuid.UUID, s Source) (Source, error) {
	if err := s.validate(); err != nil {
		return Source{}, err
	}
	tx, err := db.Begin()
	if err != nil {
		return Source{}, err
	}
	defer tx.Rollback()

	if s.ID == uuid.Nil {
		s.ID = uuid.New()
		_, err = tx.Exec(
			`INSERT INTO income_sources (id, user_id, name, schedule, day_of_month, every_days, anchor_date, weekend_rule)
			 VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
			s.ID, userID, s.Name, s.Schedule, s.DayOfMonth, s.EveryDays, s.AnchorDate, s.WeekendRule,
		)
	} else {
		var res sql.Result
		res, err = tx.Exec(
			`UPDATE income_sources SET name=$3, schedule=$4, day_of_month=$5, every_days=$6, anchor_date=$7, weekend_rule=$8
			 WHERE id=$1 AND user_id=$2`,
			s.ID, userID, s.Name, s.Schedule, s.DayOfMonth, s.EveryDays, s.AnchorDate, s.WeekendRule,
		)
		if err == nil {
			if n, _ := res.RowsAffected(); n == 0 {
				return Source{}, ErrNotFound
			}
		}
	}
	if err != nil {
		return Source{}, err
	}
	if _, err := tx.Exec(`DELETE FROM income_source_series WHERE income_source_id=$1`, s.ID); err != nil {
		return Source{}, err
	}
	for _, seriesID := range s.SeriesIDs {
		// The series must be the user's own money in; the composite key
		// checks the owner, this checks the direction.
		res, err := tx.Exec(
			`INSERT INTO income_source_series (income_source_id, user_id, series_id)
			 SELECT $1, $2, ps.id FROM payment_series ps WHERE ps.id=$3 AND ps.user_id=$2 AND ps.direction='CRDT'`,
			s.ID, userID, seriesID,
		)
		if isConstraintViolation(err) {
			return Source{}, ErrInvalidSeries
		}
		if err != nil {
			return Source{}, err
		}
		if n, _ := res.RowsAffected(); n == 0 {
			return Source{}, ErrInvalidSeries
		}
	}
	// Linking a payment by hand outranks having said it isn't pay.
	if _, err := tx.Exec(
		`DELETE FROM income_suggestion_dismissals WHERE user_id=$1 AND series_id = ANY($2::uuid[])`,
		userID, uuidStrings(s.SeriesIDs),
	); err != nil {
		return Source{}, err
	}
	return s, tx.Commit()
}

func Delete(q Querier, userID, id uuid.UUID) error {
	res, err := q.Exec(`DELETE FROM income_sources WHERE id=$1 AND user_id=$2`, id, userID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

func isConstraintViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && (pgErr.Code == "23505" || pgErr.Code == "23503")
}
