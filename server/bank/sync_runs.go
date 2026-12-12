package bank

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type syncRun struct {
	ID              uuid.UUID    `json:"id"`
	ConnectionID    *uuid.UUID   `json:"connection_id"`
	Trigger         Trigger      `json:"trigger"`
	Status          string       `json:"status"`
	Failure         *syncFailure `json:"failure"`
	NewTransactions int          `json:"new_transactions"`
	Recategorized   int          `json:"recategorized"`
	StartedAt       time.Time    `json:"started_at"`
	FinishedAt      *time.Time   `json:"finished_at"`
}

const syncRunColumns = `id, connection_id, trigger, status, failure, new_transactions, recategorized, started_at, finished_at`

func scanSyncRun(row *sql.Row) (syncRun, error) {
	var r syncRun
	err := row.Scan(&r.ID, &r.ConnectionID, &r.Trigger, &r.Status, &r.Failure, &r.NewTransactions, &r.Recategorized, &r.StartedAt, &r.FinishedAt)
	return r, err
}

var errNoBankAccounts = errors.New("no connected bank accounts")

type errSyncCoolingDown struct{ next time.Time }

func (e errSyncCoolingDown) Error() string { return "bank sync is cooling down" }

// syncEligibility decides whether a connection may start a sync with this
// trigger: whether it has anything to sync, and when the policy next allows
// it. A legacy run (no connection: it synced every bank) counts for each.
func (s *Service) syncEligibility(userID, connID uuid.UUID, trigger Trigger) (accounts int, nextAt time.Time, err error) {
	var hasUnsynced bool
	if err := s.DB.QueryRow(
		`SELECT count(*), COALESCE(bool_or(ba.last_synced_at IS NULL), false)
		 FROM accounts ba JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.id = $1 AND bc.user_id = $2 AND bc.status = 'active'`,
		connID, userID,
	).Scan(&accounts, &hasUnsynced); err != nil {
		return 0, time.Time{}, err
	}
	rows, err := s.DB.Query(
		`SELECT trigger, started_at, failure IS NOT DISTINCT FROM 'rate_limited' FROM bank_sync_runs
		 WHERE user_id = $1 AND (connection_id = $2 OR connection_id IS NULL)
		   AND started_at > now() - interval '24 hours'
		 ORDER BY started_at DESC`, userID, connID,
	)
	if err != nil {
		return 0, time.Time{}, err
	}
	defer rows.Close()
	var recent []pastRun
	for rows.Next() {
		var r pastRun
		if err := rows.Scan(&r.Trigger, &r.StartedAt, &r.RateLimited); err != nil {
			return 0, time.Time{}, err
		}
		recent = append(recent, r)
	}
	if err := rows.Err(); err != nil {
		return 0, time.Time{}, err
	}
	return accounts, nextSyncAt(trigger, recent, hasUnsynced, time.Now()), nil
}

func (s *Service) runningSync(connID uuid.UUID) (syncRun, error) {
	return scanSyncRun(s.DB.QueryRow(
		`SELECT `+syncRunColumns+` FROM bank_sync_runs WHERE connection_id = $1 AND status = 'running'`, connID,
	))
}

// claimSync records a new run for one connection if the policy allows it,
// or returns the one already running - so the connect callback, a click and
// the scheduler never sync the same bank twice.
func (s *Service) claimSync(userID, connID uuid.UUID, trigger Trigger) (run syncRun, started bool, err error) {
	if run, err := s.runningSync(connID); err == nil {
		return run, false, nil
	} else if err != sql.ErrNoRows {
		return syncRun{}, false, err
	}

	accounts, nextAt, err := s.syncEligibility(userID, connID, trigger)
	if err != nil {
		return syncRun{}, false, err
	}
	if accounts == 0 {
		return syncRun{}, false, errNoBankAccounts
	}
	if nextAt.After(time.Now()) {
		return syncRun{}, false, errSyncCoolingDown{next: nextAt}
	}

	run, err = scanSyncRun(s.DB.QueryRow(
		`INSERT INTO bank_sync_runs (user_id, connection_id, trigger) VALUES ($1, $2, $3)
		 ON CONFLICT (connection_id) WHERE status = 'running' DO NOTHING
		 RETURNING `+syncRunColumns,
		userID, connID, trigger,
	))
	if err == sql.ErrNoRows {
		run, err = s.runningSync(connID)
		return run, false, err
	}
	if err != nil {
		return syncRun{}, false, err
	}
	return run, true, nil
}

// startSync claims a run and syncs in the background. psu is set when the
// account holder is here.
func (s *Service) startSync(userID, connID uuid.UUID, trigger Trigger, psu *PSU) (syncRun, bool, error) {
	run, started, err := s.claimSync(userID, connID, trigger)
	if started {
		go s.runSync(s.EB.ForPSU(psu), run.ID, userID, connID)
	}
	return run, started, err
}

// startSyncAll starts every connection that may sync now, returning the runs
// started or already running. With none, the soonest cooldown (or "no
// accounts") explains why.
func (s *Service) startSyncAll(userID uuid.UUID, trigger Trigger, psu *PSU) ([]syncRun, error) {
	connIDs, err := s.activeConnectionIDs(userID)
	if err != nil {
		return nil, err
	}
	runs := []syncRun{}
	var soonest *errSyncCoolingDown
	for _, connID := range connIDs {
		run, _, err := s.startSync(userID, connID, trigger, psu)
		var coolingDown errSyncCoolingDown
		switch {
		case err == nil:
			runs = append(runs, run)
		case errors.As(err, &coolingDown):
			if soonest == nil || coolingDown.next.Before(soonest.next) {
				soonest = &coolingDown
			}
		case errors.Is(err, errNoBankAccounts):
		default:
			return nil, err
		}
	}
	if len(runs) == 0 && soonest != nil {
		return nil, *soonest
	}
	if len(runs) == 0 {
		return nil, errNoBankAccounts
	}
	return runs, nil
}

func (s *Service) activeConnectionIDs(userID uuid.UUID) ([]uuid.UUID, error) {
	rows, err := s.DB.Query(
		`SELECT id FROM bank_connections WHERE user_id = $1 AND status = 'active' ORDER BY created_at`, userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

func (s *Service) runSync(eb *EnableBankingClient, runID, userID, connID uuid.UUID) {
	finish := func(counts syncCounts, failure syncFailure) {
		status, failureCol := "succeeded", sql.NullString{}
		if failure != "" {
			status, failureCol = "failed", sql.NullString{String: string(failure), Valid: true}
		}
		if _, err := s.DB.Exec(
			`UPDATE bank_sync_runs SET status=$1, failure=$2, new_transactions=$3, recategorized=$4, finished_at=now() WHERE id=$5`,
			status, failureCol, counts.NewTransactions, counts.Recategorized, runID,
		); err != nil {
			log.Println("Error finishing bank sync run:", err)
		}
	}
	defer func() {
		if p := recover(); p != nil {
			log.Println("Bank sync panicked:", p)
			finish(syncCounts{}, failureInternal)
		}
	}()

	// The post-sync work (series reconcile, recategorize) is per user, so a
	// user's banks sync one at a time; a second waits here, still "running".
	// A Postgres lock, so this holds across server instances too.
	unlock, err := s.lockUserSync(userID)
	if err != nil {
		log.Println("Error taking bank sync lock:", err)
		finish(syncCounts{}, failureInternal)
		return
	}
	defer unlock()
	finish(s.syncAccounts(eb, userID, connID))
}

func (s *Service) lockUserSync(userID uuid.UUID) (func(), error) {
	ctx := context.Background()
	conn, err := s.DB.Conn(ctx)
	if err != nil {
		return nil, err
	}
	const key = `hashtextextended($1::text, 0)`
	if _, err := conn.ExecContext(ctx, `SELECT pg_advisory_lock(`+key+`)`, userID.String()); err != nil {
		conn.Close()
		return nil, err
	}
	return func() {
		if _, err := conn.ExecContext(ctx, `SELECT pg_advisory_unlock(`+key+`)`, userID.String()); err != nil {
			log.Println("Error releasing bank sync lock:", err)
		}
		conn.Close()
	}, nil
}

// latestSyncRun is the user's latest run across banks; with connID, that
// bank's latest (a legacy all-banks run counts for each).
func (s *Service) latestSyncRun(userID uuid.UUID, connID *uuid.UUID) (*syncRun, error) {
	query := `SELECT ` + syncRunColumns + ` FROM bank_sync_runs WHERE user_id = $1`
	args := []any{userID}
	if connID != nil {
		query += ` AND (connection_id = $2 OR connection_id IS NULL)`
		args = append(args, *connID)
	}
	run, err := scanSyncRun(s.DB.QueryRow(query+` ORDER BY started_at DESC LIMIT 1`, args...))
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &run, nil
}

func syncStartError(c *echo.Context, err error) error {
	var coolingDown errSyncCoolingDown
	switch {
	case errors.Is(err, errNoBankAccounts):
		return c.JSON(404, map[string]string{"error": "no_bank_accounts", "message": "Connect a bank first."})
	case errors.As(err, &coolingDown):
		return c.JSON(429, map[string]any{
			"error":        "sync_rate_limited",
			"message":      "Your bank was read a moment ago - try again later.",
			"next_sync_at": coolingDown.next.UTC().Format(time.RFC3339),
		})
	}
	log.Println("Error starting bank sync:", err)
	return c.JSON(500, "internal server error")
}

// requestPSU is the account holder making this request. The IP comes from
// Echo's IPExtractor, which only trusts forwarding headers from the proxies
// in front of the API.
func requestPSU(c *echo.Context) *PSU {
	return &PSU{IP: c.RealIP(), UserAgent: c.Request().UserAgent()}
}

// userTrigger reads ?reason=app_open; anything else is a click.
func userTrigger(c *echo.Context) Trigger {
	if c.QueryParam("reason") == string(TriggerAppOpen) {
		return TriggerAppOpen
	}
	return TriggerManual
}

// StartSync - POST /bank/sync[?reason=app_open] - wrapped in requireAuth.
// Starts every bank that may sync now; returns their runs - poll each via
// GET /bank/sync/:id.
func (s *Service) StartSync(c *echo.Context) error {
	if s.EB == nil {
		return c.JSON(503, "bank sync is not configured")
	}
	runs, err := s.startSyncAll(auth.UserIDFromContext(c), userTrigger(c), requestPSU(c))
	if err != nil {
		return syncStartError(c, err)
	}
	return c.JSON(202, runs)
}

// StartConnectionSync - POST /bank/connections/:id/sync - wrapped in
// requireAuth. Starts that bank's sync, or returns the one running.
func (s *Service) StartConnectionSync(c *echo.Context) error {
	if s.EB == nil {
		return c.JSON(503, "bank sync is not configured")
	}
	connID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid connection id")
	}
	run, started, err := s.startSync(auth.UserIDFromContext(c), connID, userTrigger(c), requestPSU(c))
	if err != nil {
		return syncStartError(c, err)
	}
	if started {
		return c.JSON(202, run)
	}
	return c.JSON(200, run)
}

// GetSyncRun - GET /bank/sync/:id - wrapped in requireAuth.
func (s *Service) GetSyncRun(c *echo.Context) error {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid run id")
	}
	run, err := scanSyncRun(s.DB.QueryRow(
		`SELECT `+syncRunColumns+` FROM bank_sync_runs WHERE id = $1 AND user_id = $2`,
		id, auth.UserIDFromContext(c),
	))
	if err == sql.ErrNoRows {
		return c.JSON(404, "run not found")
	}
	if err != nil {
		log.Println("Error loading bank sync run:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, run)
}

// FailInterruptedSyncRuns marks runs a restart cut short, so the
// one-running-per-user index doesn't keep a dead run alive forever.
func (s *Service) FailInterruptedSyncRuns() error {
	res, err := s.DB.Exec(
		`UPDATE bank_sync_runs SET status='failed', failure='internal', finished_at=now() WHERE status='running'`,
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n > 0 {
		log.Printf("Marked %d interrupted bank sync run(s) as failed", n)
	}
	return nil
}
