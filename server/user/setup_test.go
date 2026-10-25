package user

import (
	"testing"
	"time"
)

func TestCompleteSetupIsIdempotent(t *testing.T) {
	db := testDB(t)
	id := testPasswordUser(t, db, uniqueEmail(t))

	var before *time.Time
	if err := db.QueryRow("SELECT setup_completed_at FROM users WHERE id=$1", id).Scan(&before); err != nil {
		t.Fatal(err)
	}
	if before != nil {
		t.Fatalf("new user already set up at %v", before)
	}

	first, err := completeSetup(db, id)
	if err != nil {
		t.Fatal(err)
	}
	second, err := completeSetup(db, id)
	if err != nil {
		t.Fatal(err)
	}
	if !first.Equal(second) {
		t.Errorf("second completion moved the timestamp: %v -> %v", first, second)
	}
}
