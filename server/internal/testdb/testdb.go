// Package testdb gives integration tests a migrated Postgres. It only ever
// uses TEST_DATABASE_URL - never the app's own connection settings, so a
// test run can't touch a real instance's data.
package testdb

import (
	"context"
	"database/sql"
	"os"
	"sync"
	"testing"

	"github.com/devnyxie/relorum/db"
	_ "github.com/jackc/pgx/v5/stdlib"
)

var (
	migrateOnce sync.Once
	migrateErr  error
)

// Open skips the test when TEST_DATABASE_URL is unset or unreachable.
func Open(t *testing.T) *sql.DB {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set - skipping integration test")
	}
	conn, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatalf("sql.Open: %v", err)
	}
	if err := conn.Ping(); err != nil {
		conn.Close()
		t.Skipf("test database not reachable: %v", err)
	}
	migrateOnce.Do(func() { migrateErr = migrateLocked(conn) })
	if migrateErr != nil {
		conn.Close()
		t.Fatalf("migrating test database: %v", migrateErr)
	}
	t.Cleanup(func() { conn.Close() })
	return conn
}

// migrateLocked: test packages run as parallel processes against one
// database, so only one may migrate at a time.
func migrateLocked(conn *sql.DB) error {
	ctx := context.Background()
	lock, err := conn.Conn(ctx)
	if err != nil {
		return err
	}
	defer lock.Close()
	if _, err := lock.ExecContext(ctx, `SELECT pg_advisory_lock(hashtext('relorum.testdb.migrate'))`); err != nil {
		return err
	}
	defer lock.ExecContext(ctx, `SELECT pg_advisory_unlock(hashtext('relorum.testdb.migrate'))`)
	if err := db.Migrate(conn); err != nil {
		return err
	}
	return seedRates(conn)
}

// seedRates gives every known currency a fixed rate for each day of the
// last two years, so money tests don't depend on a live sync. The common
// ones are close to real; the rest only need to exist.
func seedRates(conn *sql.DB) error {
	_, err := conn.Exec(`
		INSERT INTO fx_daily (day, currency, per_eur, source_id, observed_on)
		SELECT d::date, c.code,
		       COALESCE(r.per_eur, 1 + ascii(substr(c.code, 1, 1)) % 17 + ascii(substr(c.code, 2, 1)) % 7),
		       'ecb', d::date
		FROM generate_series(current_date - 730, current_date, interval '1 day') d
		CROSS JOIN currencies c
		LEFT JOIN (VALUES ('EUR', 1.0), ('PLN', 4.27), ('USD', 1.08), ('GBP', 0.85), ('CHF', 0.94), ('JPY', 162.0), ('RUB', 100.0)) r(currency, per_eur)
		  ON r.currency = c.code
		ON CONFLICT DO NOTHING`)
	return err
}
