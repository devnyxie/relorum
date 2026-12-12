package bank

import (
	"context"
	"errors"
	"log"
	"time"

	"github.com/google/uuid"
)

// How often the scheduler looks for banks due a read. The policy, not this,
// decides how often each bank is actually read.
const schedulerTick = 15 * time.Minute

// RunScheduler keeps every active connection current without anyone opening
// the app, within the unattended-read limits (see nextSyncAt). It blocks
// until ctx ends.
func (s *Service) RunScheduler(ctx context.Context) {
	if s.EB == nil {
		return
	}
	log.Println("Background bank sync: on")
	// Give a fresh boot a moment before the first round.
	timer := time.NewTimer(time.Minute)
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
		}
		s.scheduledRound(ctx)
		timer.Reset(schedulerTick)
	}
}

// scheduledRound reads every due bank one at a time: a handful of banks never
// needs parallelism, and the banks prefer a gentle client.
func (s *Service) scheduledRound(ctx context.Context) {
	// One instance runs the round; another API process sharing the database
	// skips it.
	conn, err := s.DB.Conn(ctx)
	if err != nil {
		log.Println("Background bank sync:", err)
		return
	}
	defer conn.Close()
	var got bool
	if err := conn.QueryRowContext(ctx, `SELECT pg_try_advisory_lock(hashtext('relorum.bank.scheduler'))`).Scan(&got); err != nil || !got {
		return
	}
	defer conn.ExecContext(context.Background(), `SELECT pg_advisory_unlock(hashtext('relorum.bank.scheduler'))`)

	due, err := s.consentedConnections()
	if err != nil {
		log.Println("Background bank sync: listing connections:", err)
		return
	}
	for _, c := range due {
		if ctx.Err() != nil {
			return
		}
		run, started, err := s.claimSync(c.userID, c.connID, TriggerScheduled)
		var coolingDown errSyncCoolingDown
		switch {
		case errors.As(err, &coolingDown), errors.Is(err, errNoBankAccounts):
			continue
		case err != nil:
			log.Println("Background bank sync: claiming a run:", err)
			continue
		case !started:
			continue
		}
		s.runSync(s.EB, run.ID, c.userID, c.connID)
	}
}

type userConnection struct{ userID, connID uuid.UUID }

// consentedConnections are the active connections whose bank consent hasn't
// expired; an expired one waits for its owner to reconnect.
func (s *Service) consentedConnections() ([]userConnection, error) {
	rows, err := s.DB.Query(
		`SELECT user_id, id FROM bank_connections
		 WHERE status = 'active' AND (valid_until IS NULL OR valid_until > now())
		 ORDER BY created_at`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []userConnection
	for rows.Next() {
		var c userConnection
		if err := rows.Scan(&c.userID, &c.connID); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}
