package items_test

// This package's first tests. There's no test-database provisioning
// convention anywhere in this repo yet, so these connect directly to the
// same dev Postgres server/main.go uses (see server/.env) and skip
// cleanly if it isn't reachable - a real relational store, not a mock,
// per this repo's own "no easy ways" standing instruction. Each test
// creates and tears down its own throwaway user (cascading to whatever
// items/events it creates), so they're safe to run against a real dev DB
// with existing data in it.

import (
	"database/sql"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/devnyxie/relorum/items"
	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/joho/godotenv"
)

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	_ = godotenv.Load("../.env")
	user := os.Getenv("POSTGRES_USER")
	pass := os.Getenv("POSTGRES_PASSWORD")
	port := os.Getenv("POSTGRES_PORT")
	name := os.Getenv("POSTGRES_DB")
	host := os.Getenv("POSTGRES_HOST")
	if user == "" || pass == "" || port == "" || name == "" || host == "" {
		t.Skip("Postgres connection env vars not set (see server/.env) - skipping integration test")
	}
	dsn := fmt.Sprintf("postgres://%s:%s@%s:%s/%s?sslmode=disable", user, pass, host, port, name)
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatalf("sql.Open: %v", err)
	}
	if err := db.Ping(); err != nil {
		t.Skipf("Postgres not reachable at %s:%s - skipping integration test (%v)", host, port, err)
	}
	t.Cleanup(func() { db.Close() })
	return db
}

// testUser creates a throwaway user row, cleaned up (cascading to any
// items/events created against it) when the test ends.
func testUser(t *testing.T, db *sql.DB) uuid.UUID {
	t.Helper()
	userID := uuid.New()
	_, err := db.Exec(
		`INSERT INTO users (id, username, email, first_name, last_name) VALUES ($1,$2,$3,'Items','Test')`,
		userID, "items-test-"+userID.String(), "items-test-"+userID.String()+"@example.invalid",
	)
	if err != nil {
		t.Fatalf("creating test user: %v", err)
	}
	t.Cleanup(func() {
		if _, err := db.Exec(`DELETE FROM users WHERE id=$1`, userID); err != nil {
			t.Errorf("cleaning up test user: %v", err)
		}
	})
	return userID
}

// TestCadenceLogEvent_OncePerCycleAppliesToObligationToo is a regression
// test for the bug found during the architecture review: the once-per-
// cycle guard used to check `itemType == "subscription"` only, so an
// obligation (e.g. "Rent") could be logged as paid any number of times
// before its due date with no guard at all. Exercises the guard through
// the package's own interface, against a real Postgres, with no HTTP
// involved - the first opportunity this repo has had to test this rule at
// all.
func TestCadenceLogEvent_OncePerCycleAppliesToObligationToo(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	price := 100.0

	// A forward-looking anchor (10 days out): predictedNext becomes the
	// anchor itself, no seed event is created (see CadenceCreate) - so the
	// item starts with eventCount==0, exercising that carve-out too.
	future := today.AddDate(0, 0, 10)
	itemID, err := items.CadenceCreate(db, userID, "obligation", "Rent", "Finance", sql.NullString{}, &price, 30, future, today)
	if err != nil {
		t.Fatalf("CadenceCreate: %v", err)
	}

	// First log (eventCount==0 carve-out): should succeed even though
	// predictedNext is still in the future, and advances predictedNext to
	// today+30.
	if _, err := items.CadenceLogEvent(db, userID, itemID, today, &price, sql.NullString{}, today); err != nil {
		t.Fatalf("expected first log to succeed via the eventCount==0 carve-out, got %v", err)
	}

	// Second log the same day: an obligation's next payment isn't due for
	// 30 more days - this must be rejected exactly like a subscription
	// would be.
	_, err = items.CadenceLogEvent(db, userID, itemID, today, &price, sql.NullString{}, today)
	if err == nil {
		t.Fatal("expected the once-per-cycle guard to reject a second log before the next due date, got nil error")
	}
	var onceCycle *items.OnceCycleError
	if !errors.As(err, &onceCycle) {
		t.Fatalf("expected *items.OnceCycleError, got %T: %v", err, err)
	}
}

// TestStockCreateAndLogEvent_DerivesStockCountLive proves out StockCreate's
// seeding behaviour and StockLogEvent's derived-count math (see
// CurrentStockCount - stock count is never a stored column, always
// count(purchase) - count(cycleKind) - count(adjustment)).
func TestStockCreateAndLogEvent_DerivesStockCountLive(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)

	// Consumable's seed event is a 'purchase' (see StockCreate), so a
	// freshly created consumable should already show a derived count of 1.
	itemID, err := items.StockCreate(db, userID, "consumable", "Toothpaste", "Household", sql.NullString{}, nil, 20, 40, today.AddDate(0, 0, -60))
	if err != nil {
		t.Fatalf("StockCreate: %v", err)
	}
	cycleKind := items.EventKindForType("consumable")

	count, err := items.CurrentStockCount(db, itemID, cycleKind)
	if err != nil {
		t.Fatalf("CurrentStockCount: %v", err)
	}
	if count != 1 {
		t.Fatalf("expected seeded stock count of 1, got %d", count)
	}

	// Logging a real 'consumed' cycle event uses up the seeded unit -
	// derived count should drop back to 0.
	if _, err := items.StockLogEvent(db, userID, itemID, today, nil, sql.NullString{}); err != nil {
		t.Fatalf("StockLogEvent: %v", err)
	}
	count, err = items.CurrentStockCount(db, itemID, cycleKind)
	if err != nil {
		t.Fatalf("CurrentStockCount after log: %v", err)
	}
	if count != 0 {
		t.Fatalf("expected stock count to drop to 0 after consuming the seeded unit, got %d", count)
	}

	// Logging again at a derived count of 0 must be rejected - otherwise the
	// real purchase-minus-consumed count goes negative while the count shown
	// to the user stays clamped at 0.
	if _, err := items.StockLogEvent(db, userID, itemID, today, nil, sql.NullString{}); !errors.Is(err, items.ErrOutOfStock) {
		t.Fatalf("expected ErrOutOfStock logging a consumable already at 0 stock, got %v", err)
	}
	count, err = items.CurrentStockCount(db, itemID, cycleKind)
	if err != nil {
		t.Fatalf("CurrentStockCount after rejected log: %v", err)
	}
	if count != 0 {
		t.Fatalf("rejected log must not change the derived stock count, got %d", count)
	}
}

// TestStockLogEvent_DurableIgnoresZeroStockGuard proves the ErrOutOfStock
// guard is consumable-only: durable has no discrete stock count of its own
// (see usesQuantityStock in lib/domain.ts, which gates on item type
// "consumable" specifically) so its "replacement" cycle event must remain
// loggable regardless of the derived count.
func TestStockLogEvent_DurableIgnoresZeroStockGuard(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)

	itemID, err := items.StockCreate(db, userID, "durable", "Running shoes", "Health & care", sql.NullString{}, nil, 90, 180, today.AddDate(0, 0, -200))
	if err != nil {
		t.Fatalf("StockCreate: %v", err)
	}

	// Durable's seed event is its own cycle kind ('replacement'), not
	// 'purchase' - so its derived count is 0 from the moment it's created.
	// Logging a replacement must still succeed.
	if _, err := items.StockLogEvent(db, userID, itemID, today, nil, sql.NullString{}); err != nil {
		t.Fatalf("expected durable's replacement log to succeed despite a derived count of 0, got %v", err)
	}
}
