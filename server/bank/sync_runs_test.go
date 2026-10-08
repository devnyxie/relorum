package bank

// Same convention as server/tags' tests: a real dev Postgres (server/.env),
// skipped if unreachable, each test on its own throwaway user. EB is nil, so
// a started run fails fast in the background - these tests are about who
// gets to start one, not what it imports.

import (
	"database/sql"
	"errors"
	"fmt"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/joho/godotenv"
)

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	_ = godotenv.Load("../.env")
	user, pass := os.Getenv("POSTGRES_USER"), os.Getenv("POSTGRES_PASSWORD")
	port, name, host := os.Getenv("POSTGRES_PORT"), os.Getenv("POSTGRES_DB"), os.Getenv("POSTGRES_HOST")
	if user == "" || pass == "" || port == "" || name == "" || host == "" {
		t.Skip("Postgres connection env vars not set (see server/.env) - skipping integration test")
	}
	db, err := sql.Open("pgx", fmt.Sprintf("postgres://%s:%s@%s:%s/%s?sslmode=disable", user, pass, host, port, name))
	if err != nil {
		t.Fatalf("sql.Open: %v", err)
	}
	if err := db.Ping(); err != nil {
		t.Skipf("Postgres not reachable - skipping integration test (%v)", err)
	}
	t.Cleanup(func() { db.Close() })
	return db
}

func testUser(t *testing.T, db *sql.DB) uuid.UUID {
	t.Helper()
	userID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO users (id, username, email, first_name, last_name, currency) VALUES ($1,$2,$3,'Sync','Test','PLN')`,
		userID, "sync-test-"+userID.String(), "sync-test-"+userID.String()+"@example.invalid",
	); err != nil {
		t.Fatalf("creating test user: %v", err)
	}
	t.Cleanup(func() { db.Exec(`DELETE FROM users WHERE id=$1`, userID) })
	return userID
}

func testAccount(t *testing.T, db *sql.DB, userID uuid.UUID, lastSynced *time.Time) {
	t.Helper()
	connID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, created_at) VALUES ($1,$2,'Mock ASPSP','PL',$3,now())`,
		connID, userID, uuid.NewString(),
	); err != nil {
		t.Fatalf("creating test connection: %v", err)
	}
	if _, err := db.Exec(
		`INSERT INTO bank_accounts (id, connection_id, account_uid, last_synced_at, created_at) VALUES ($1,$2,$3,$4,now())`,
		uuid.New(), connID, uuid.NewString(), lastSynced,
	); err != nil {
		t.Fatalf("creating test account: %v", err)
	}
}

func TestStartSync_StartsDuringARunningSyncJoinIt(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	testAccount(t, db, userID, nil)
	var runningID uuid.UUID
	if err := db.QueryRow(
		`INSERT INTO bank_sync_runs (user_id) VALUES ($1) RETURNING id`, userID,
	).Scan(&runningID); err != nil {
		t.Fatalf("seeding running run: %v", err)
	}
	s := &Service{DB: db}

	var wg sync.WaitGroup
	for range 5 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			run, started, err := s.startSync(userID)
			if err != nil || started || run.ID != runningID {
				t.Errorf("startSync = (%v, started %v, %v), want the running run %v", run.ID, started, err, runningID)
			}
		}()
	}
	wg.Wait()
}

func TestStartSync_CooldownCountsFromTheLastRunUnlessAnAccountIsNew(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	t.Setenv("DISABLE_BANK_SYNC_COOLDOWN", "false")
	yesterday := time.Now().Add(-48 * time.Hour)
	testAccount(t, db, userID, &yesterday)
	if _, err := db.Exec(
		`INSERT INTO bank_sync_runs (user_id, status, started_at, finished_at) VALUES ($1,'succeeded',now() - interval '1 hour',now())`,
		userID,
	); err != nil {
		t.Fatalf("seeding run: %v", err)
	}
	s := &Service{DB: db}

	var coolingDown errSyncCoolingDown
	if _, _, err := s.startSync(userID); !errors.As(err, &coolingDown) {
		t.Fatalf("startSync an hour after the last run = %v, want the cooldown", err)
	}

	testAccount(t, db, userID, nil)
	if _, ok, err := s.startSync(userID); err != nil || !ok {
		t.Errorf("startSync with a never-synced account = (started %v, %v), want a new run", ok, err)
	}
}

func TestStartSync_NoAccounts(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	s := &Service{DB: db}

	if _, _, err := s.startSync(userID); !errors.Is(err, errNoBankAccounts) {
		t.Errorf("startSync = %v, want errNoBankAccounts", err)
	}
}
