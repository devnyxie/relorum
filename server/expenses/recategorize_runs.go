package expenses

import (
	"database/sql"
	"log"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type recategorizeRun struct {
	ID         uuid.UUID  `json:"id"`
	Status     string     `json:"status"`
	Total      int        `json:"total"`
	Processed  int        `json:"processed"`
	Changed    int        `json:"changed"`
	StartedAt  time.Time  `json:"started_at"`
	FinishedAt *time.Time `json:"finished_at"`
}

const recategorizeRunColumns = `id, status, total, processed, changed, started_at, finished_at`

func scanRecategorizeRun(row *sql.Row) (recategorizeRun, error) {
	var r recategorizeRun
	err := row.Scan(&r.ID, &r.Status, &r.Total, &r.Processed, &r.Changed, &r.StartedAt, &r.FinishedAt)
	return r, err
}

// How often a running pass writes its progress back.
const recategorizeProgressInterval = 500 * time.Millisecond

// StartRecategorize - POST /bank/expenses/recategorize - wrapped in
// requireAuth. Starts a background pass, or returns the one already running
// for this user; poll GET /bank/expenses/recategorize/:id for progress.
func (s *Service) StartRecategorize(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)

	run, err := scanRecategorizeRun(s.DB.QueryRow(
		`INSERT INTO recategorize_runs (user_id) VALUES ($1)
		 ON CONFLICT (user_id) WHERE status = 'running' DO NOTHING
		 RETURNING `+recategorizeRunColumns,
		userID,
	))
	if err == sql.ErrNoRows {
		run, err = scanRecategorizeRun(s.DB.QueryRow(
			`SELECT `+recategorizeRunColumns+` FROM recategorize_runs WHERE user_id=$1 AND status='running'`, userID,
		))
		if err != nil {
			log.Println("Error loading running recategorize:", err)
			return c.JSON(500, "internal server error")
		}
		return c.JSON(200, run)
	}
	if err != nil {
		log.Println("Error starting recategorize:", err)
		return c.JSON(500, "internal server error")
	}

	if _, err := s.DB.Exec(`DELETE FROM recategorize_runs WHERE user_id=$1 AND id<>$2`, userID, run.ID); err != nil {
		log.Println("Error pruning old recategorize runs:", err)
	}

	go s.runRecategorize(run.ID, userID)
	return c.JSON(202, run)
}

// GetRecategorizeRun - GET /bank/expenses/recategorize/:id - wrapped in
// requireAuth.
func (s *Service) GetRecategorizeRun(c *echo.Context) error {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(400, "invalid run id")
	}
	run, err := scanRecategorizeRun(s.DB.QueryRow(
		`SELECT `+recategorizeRunColumns+` FROM recategorize_runs WHERE id=$1 AND user_id=$2`,
		id, auth.UserIDFromContext(c),
	))
	if err == sql.ErrNoRows {
		return c.JSON(404, "run not found")
	}
	if err != nil {
		log.Println("Error loading recategorize run:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, run)
}

func (s *Service) runRecategorize(runID, userID uuid.UUID) {
	finish := func(status string, changed int) {
		if _, err := s.DB.Exec(
			`UPDATE recategorize_runs SET status=$1, changed=$2, processed=total, finished_at=now() WHERE id=$3`,
			status, changed, runID,
		); err != nil {
			log.Println("Error finishing recategorize run:", err)
		}
	}
	defer func() {
		if p := recover(); p != nil {
			log.Println("Recategorize panicked:", p)
			finish("failed", 0)
		}
	}()

	var lastFlush time.Time
	changed, err := s.RecategorizeAll(userID, func(processed, total int) {
		if processed < total && time.Since(lastFlush) < recategorizeProgressInterval {
			return
		}
		lastFlush = time.Now()
		if _, err := s.DB.Exec(
			`UPDATE recategorize_runs SET processed=$1, total=$2 WHERE id=$3`, processed, total, runID,
		); err != nil {
			log.Println("Error saving recategorize progress:", err)
		}
	})
	if err != nil {
		log.Println("Error recategorizing transactions:", err)
		finish("failed", 0)
		return
	}
	finish("succeeded", changed)
}

// FailInterruptedRecategorizeRuns marks runs a restart cut short, so the
// one-running-per-user index doesn't keep a dead run alive forever.
func (s *Service) FailInterruptedRecategorizeRuns() error {
	res, err := s.DB.Exec(`UPDATE recategorize_runs SET status='failed', finished_at=now() WHERE status='running'`)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n > 0 {
		log.Printf("Marked %d interrupted recategorize run(s) as failed", n)
	}
	return nil
}
