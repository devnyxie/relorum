package bank

import (
	"context"

	"github.com/google/uuid"
)

// tryLockSync makes a user's sync exclusive: a second request while one is
// running (a page firing its post-connect sync twice) is turned away
// instead of importing and clustering the same transactions in parallel.
// The lock is session-level, held on one dedicated connection until
// release, and dies with that connection if the process does.
func (s *Service) tryLockSync(ctx context.Context, userID uuid.UUID) (release func(), ok bool, err error) {
	conn, err := s.DB.Conn(ctx)
	if err != nil {
		return nil, false, err
	}
	key := "bank_sync:" + userID.String()
	if err := conn.QueryRowContext(ctx, `SELECT pg_try_advisory_lock(hashtextextended($1, 0))`, key).Scan(&ok); err != nil || !ok {
		conn.Close()
		return nil, false, err
	}
	return func() {
		conn.ExecContext(context.Background(), `SELECT pg_advisory_unlock(hashtextextended($1, 0))`, key)
		conn.Close()
	}, true, nil
}
