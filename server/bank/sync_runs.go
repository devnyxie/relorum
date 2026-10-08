package bank

import (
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
	Status          string       `json:"status"`
	Failure         *syncFailure `json:"failure"`
	NewTransactions int          `json:"new_transactions"`
	Recategorized   int          `json:"recategorized"`
	StartedAt       time.Time    `json:"started_at"`
	FinishedAt      *time.Time   `json:"finished_at"`
}

const syncRunColumns = `id, status, failure, new_transactions, recategorized, started_at, finished_at`

func scanSyncRun(row *sql.Row) (syncRun, error) {
	var r syncRun
	err := row.Scan(&r.ID, &r.Status, &r.Failure, &r.NewTransactions, &r.Recategorized, &r.StartedAt, &r.FinishedAt)
	return r, err
}

var errNoBankAccounts = errors.New("no connected bank accounts")

type errSyncCoolingDown struct{ next time.Time }

func (e errSyncCoolingDown) Error() string { return "bank sync is cooling down" }

// syncEligibility is what decides whether a new sync may start: whether there
// is anything to sync, and whether the daily cooldown applies.
func (s *Service) syncEligibility(userID uuid.UUID) (accounts int, nextSyncAt *time.Time, err error) {
	var hasUnsynced bool
	if err := s.DB.QueryRow(
		`SELECT count(*), COALESCE(bool_or(ba.last_synced_at IS NULL), false)
		 FROM bank_accounts ba JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND bc.status = 'active'`,
		userID,
	).Scan(&accounts, &hasUnsynced); err != nil {
		return 0, nil, err
	}
	var lastStarted sql.NullTime
	if err := s.DB.QueryRow(
		`SELECT max(started_at) FROM bank_sync_runs WHERE user_id = $1`, userID,
	).Scan(&lastStarted); err != nil {
		return 0, nil, err
	}
	return accounts, syncCooldownStatus(lastStarted, hasUnsynced), nil
}

func (s *Service) runningSync(userID uuid.UUID) (syncRun, error) {
	return scanSyncRun(s.DB.QueryRow(
		`SELECT `+syncRunColumns+` FROM bank_sync_runs WHERE user_id = $1 AND status = 'running'`, userID,
	))
}

// startSync starts a background sync for the user, or returns the one
// already running - so the connect callback and a click never sync twice.
func (s *Service) startSync(userID uuid.UUID) (run syncRun, started bool, err error) {
	if run, err := s.runningSync(userID); err == nil {
		return run, false, nil
	} else if err != sql.ErrNoRows {
		return syncRun{}, false, err
	}

	accounts, nextSyncAt, err := s.syncEligibility(userID)
	if err != nil {
		return syncRun{}, false, err
	}
	if accounts == 0 {
		return syncRun{}, false, errNoBankAccounts
	}
	if nextSyncAt != nil {
		return syncRun{}, false, errSyncCoolingDown{next: *nextSyncAt}
	}

	run, err = scanSyncRun(s.DB.QueryRow(
		`INSERT INTO bank_sync_runs (user_id) VALUES ($1)
		 ON CONFLICT (user_id) WHERE status = 'running' DO NOTHING
		 RETURNING `+syncRunColumns,
		userID,
	))
	if err == sql.ErrNoRows {
		run, err = s.runningSync(userID)
		return run, false, err
	}
	if err != nil {
		return syncRun{}, false, err
	}
	go s.runSync(run.ID, userID)
	return run, true, nil
}

func (s *Service) runSync(runID, userID uuid.UUID) {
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
	finish(s.syncAccounts(userID))
}

func (s *Service) latestSyncRun(userID uuid.UUID) (*syncRun, error) {
	run, err := scanSyncRun(s.DB.QueryRow(
		`SELECT `+syncRunColumns+` FROM bank_sync_runs WHERE user_id = $1 ORDER BY started_at DESC LIMIT 1`, userID,
	))
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &run, nil
}

// StartSync - POST /bank/sync - wrapped in requireAuth. Starts a background
// sync, or returns the one already running; poll GET /bank/sync/:id.
func (s *Service) StartSync(c *echo.Context) error {
	if s.EB == nil {
		return c.JSON(503, "bank sync is not configured")
	}
	run, started, err := s.startSync(auth.UserIDFromContext(c))
	var coolingDown errSyncCoolingDown
	switch {
	case errors.Is(err, errNoBankAccounts):
		return c.JSON(404, map[string]string{"error": "no_bank_accounts", "message": "Connect a bank first."})
	case errors.As(err, &coolingDown):
		return c.JSON(429, map[string]any{
			"error":        "sync_rate_limited",
			"message":      "You can sync once a day - try again later.",
			"next_sync_at": coolingDown.next.UTC().Format(time.RFC3339),
		})
	case err != nil:
		log.Println("Error starting bank sync:", err)
		return c.JSON(500, "internal server error")
	case started:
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
