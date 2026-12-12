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
		`INSERT INTO users (id, username, email, first_name, last_name, primary_currency) VALUES ($1,$2,$3,'Sync','Test','PLN')`,
		userID, "sync-test-"+userID.String(), "sync-test-"+userID.String()+"@example.invalid",
	); err != nil {
		t.Fatalf("creating test user: %v", err)
	}
	t.Cleanup(func() { db.Exec(`DELETE FROM users WHERE id=$1`, userID) })
	return userID
}

// testAccount adds an account under a new connection, returning the
// connection's id.
func testAccount(t *testing.T, db *sql.DB, userID uuid.UUID, lastSynced *time.Time) uuid.UUID {
	t.Helper()
	connID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, created_at) VALUES ($1,$2,'Mock ASPSP','PL',$3,now())`,
		connID, userID, uuid.NewString(),
	); err != nil {
		t.Fatalf("creating test connection: %v", err)
	}
	if _, err := db.Exec(
		`INSERT INTO accounts (kind, color, id, connection_id, user_id, account_uid, last_synced_at, currency, created_at) VALUES ('bank', 'blue', $1,$2,$3,$4,$5,'PLN',now())`,
		uuid.New(), connID, userID, uuid.NewString(), lastSynced,
	); err != nil {
		t.Fatalf("creating test account: %v", err)
	}
	return connID
}

func TestStartSync_StartsDuringARunningSyncJoinIt(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	connID := testAccount(t, db, userID, nil)
	var runningID uuid.UUID
	if err := db.QueryRow(
		`INSERT INTO bank_sync_runs (user_id, connection_id) VALUES ($1, $2) RETURNING id`, userID, connID,
	).Scan(&runningID); err != nil {
		t.Fatalf("seeding running run: %v", err)
	}
	s := &Service{DB: db}

	var wg sync.WaitGroup
	for range 5 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			run, started, err := s.startSync(userID, connID)
			if err != nil || started || run.ID != runningID {
				t.Errorf("startSync = (%v, started %v, %v), want the running run %v", run.ID, started, err, runningID)
			}
		}()
	}
	wg.Wait()
}

func TestStartSync_CooldownIsPerBank(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	t.Setenv("DISABLE_BANK_SYNC_COOLDOWN", "false")
	yesterday := time.Now().Add(-48 * time.Hour)
	synced := testAccount(t, db, userID, &yesterday)
	other := testAccount(t, db, userID, &yesterday)
	if _, err := db.Exec(
		`INSERT INTO bank_sync_runs (user_id, connection_id, status, started_at, finished_at) VALUES ($1,$2,'succeeded',now() - interval '1 hour',now())`,
		userID, synced,
	); err != nil {
		t.Fatalf("seeding run: %v", err)
	}
	s := &Service{DB: db}

	var coolingDown errSyncCoolingDown
	if _, _, err := s.startSync(userID, synced); !errors.As(err, &coolingDown) {
		t.Fatalf("startSync of the just-synced bank = %v, want the cooldown", err)
	}
	if _, ok, err := s.startSync(userID, other); err != nil || !ok {
		t.Errorf("startSync of the other bank = (started %v, %v), want a new run", ok, err)
	}
}

func TestStartSync_LegacyAllBanksRunCountsForEachBank(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	t.Setenv("DISABLE_BANK_SYNC_COOLDOWN", "false")
	yesterday := time.Now().Add(-48 * time.Hour)
	connID := testAccount(t, db, userID, &yesterday)
	if _, err := db.Exec(
		`INSERT INTO bank_sync_runs (user_id, status, started_at, finished_at) VALUES ($1,'succeeded',now() - interval '1 hour',now())`,
		userID,
	); err != nil {
		t.Fatalf("seeding legacy run: %v", err)
	}
	s := &Service{DB: db}

	var coolingDown errSyncCoolingDown
	if _, _, err := s.startSync(userID, connID); !errors.As(err, &coolingDown) {
		t.Fatalf("startSync after a legacy all-banks run = %v, want the cooldown", err)
	}
}

func TestStartSync_NewAccountSkipsTheCooldown(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	t.Setenv("DISABLE_BANK_SYNC_COOLDOWN", "false")
	connID := testAccount(t, db, userID, nil)
	if _, err := db.Exec(
		`INSERT INTO bank_sync_runs (user_id, connection_id, status, started_at, finished_at) VALUES ($1,$2,'succeeded',now() - interval '1 hour',now())`,
		userID, connID,
	); err != nil {
		t.Fatalf("seeding run: %v", err)
	}
	s := &Service{DB: db}
	if _, ok, err := s.startSync(userID, connID); err != nil || !ok {
		t.Errorf("startSync with a never-synced account = (started %v, %v), want a new run", ok, err)
	}
}

func TestStartSyncAll_StartsEveryEligibleBank(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	t.Setenv("DISABLE_BANK_SYNC_COOLDOWN", "false")
	yesterday := time.Now().Add(-48 * time.Hour)
	a := testAccount(t, db, userID, nil)
	b := testAccount(t, db, userID, nil)
	cooling := testAccount(t, db, userID, &yesterday)
	if _, err := db.Exec(
		`INSERT INTO bank_sync_runs (user_id, connection_id, status, started_at, finished_at) VALUES ($1,$2,'succeeded',now() - interval '1 hour',now())`,
		userID, cooling,
	); err != nil {
		t.Fatalf("seeding run: %v", err)
	}
	s := &Service{DB: db}

	runs, err := s.startSyncAll(userID)
	if err != nil {
		t.Fatalf("startSyncAll: %v", err)
	}
	if len(runs) != 2 {
		t.Fatalf("want runs for the 2 eligible banks, got %d", len(runs))
	}
	var started []uuid.UUID
	rows, err := db.Query(`SELECT connection_id FROM bank_sync_runs WHERE user_id=$1 AND connection_id <> $2`, userID, cooling)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var id uuid.UUID
		rows.Scan(&id)
		started = append(started, id)
	}
	if len(started) != 2 || !((started[0] == a && started[1] == b) || (started[0] == b && started[1] == a)) {
		t.Fatalf("want runs on banks %v and %v, got %v", a, b, started)
	}
}

func TestStartSyncAll_NoAccounts(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	s := &Service{DB: db}

	if _, err := s.startSyncAll(userID); !errors.Is(err, errNoBankAccounts) {
		t.Errorf("startSyncAll = %v, want errNoBankAccounts", err)
	}
}
