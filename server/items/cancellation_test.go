package items_test

import (
	"database/sql"
	"errors"
	"testing"
	"time"

	"github.com/devnyxie/relorum/items"
	"github.com/google/uuid"
)

func createSubscription(t *testing.T, db *sql.DB, userID uuid.UUID, itemType string, today time.Time) uuid.UUID {
	t.Helper()
	price := 10.99
	paidOn := today.AddDate(0, 0, -10)
	id, err := items.CadenceCreate(db, userID, itemType, "Tunebox", "PLN", sql.NullString{}, &price, 30, paidOn, "auto")
	if err != nil {
		t.Fatalf("CadenceCreate: %v", err)
	}
	if _, err := items.CadenceLogEvent(db, userID, id, paidOn, &price, sql.NullString{}, today); err != nil {
		t.Fatalf("CadenceLogEvent: %v", err)
	}
	return id
}

func loadItem(t *testing.T, db *sql.DB, userID, itemID uuid.UUID, today time.Time) *items.Item {
	t.Helper()
	item, err := items.LoadSingleItem(db, today, userID, itemID)
	if err != nil {
		t.Fatalf("LoadSingleItem: %v", err)
	}
	return item
}

func TestCancel_LifecycleFollowsPaidUntil(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	itemID := createSubscription(t, db, userID, "subscription", today)

	if item := loadItem(t, db, userID, itemID, today); item.Lifecycle != items.LifecycleActive || item.PredictedNext == nil {
		t.Fatalf("new subscription: lifecycle %q, predictedNext %v; want active with a date", item.Lifecycle, item.PredictedNext)
	}

	paidUntil := today.AddDate(0, 0, 20)
	if err := items.Cancel(db, userID, itemID, today, paidUntil, sql.NullString{}); err != nil {
		t.Fatalf("Cancel: %v", err)
	}
	item := loadItem(t, db, userID, itemID, today)
	if item.Lifecycle != items.LifecycleEnding || item.PredictedNext != nil {
		t.Fatalf("after cancel: lifecycle %q, predictedNext %v; want ending with no date", item.Lifecycle, item.PredictedNext)
	}
	if item := loadItem(t, db, userID, itemID, paidUntil); item.Lifecycle != items.LifecycleEnding {
		t.Fatalf("on the last paid day: lifecycle %q, want ending", item.Lifecycle)
	}
	if item := loadItem(t, db, userID, itemID, paidUntil.AddDate(0, 0, 1)); item.Lifecycle != items.LifecycleInactive {
		t.Fatalf("after the paid period: lifecycle %q, want inactive", item.Lifecycle)
	}

	if err := items.Cancel(db, userID, itemID, today, paidUntil, sql.NullString{}); !errors.Is(err, items.ErrAlreadyCancelled) {
		t.Fatalf("second Cancel: got %v, want ErrAlreadyCancelled", err)
	}
	if _, err := items.CadenceLogEvent(db, userID, itemID, today, nil, sql.NullString{}, today.AddDate(0, 1, 0)); !errors.Is(err, items.ErrCancelled) {
		t.Fatalf("renewal while cancelled: got %v, want ErrCancelled", err)
	}
}

func TestCancel_OnlySubscriptions(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	itemID := createSubscription(t, db, userID, "obligation", today)

	if err := items.Cancel(db, userID, itemID, today, today, sql.NullString{}); !errors.Is(err, items.ErrWrongType) {
		t.Fatalf("Cancel on an obligation: got %v, want ErrWrongType", err)
	}
	// The schema refuses it too, whatever the code path.
	if _, err := db.Exec(`INSERT INTO subscription_cancellations (item_id, cancelled_on, paid_until) VALUES ($1, $2, $2)`, itemID, today); err == nil {
		t.Fatal("inserting a cancellation for an obligation succeeded; want a foreign key violation")
	}
}

func TestResubscribe_ManualLogsRenewalAndKeepsHistory(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	itemID := createSubscription(t, db, userID, "subscription", today)
	cancelledOn := today.AddDate(0, 0, -5)

	if err := items.Cancel(db, userID, itemID, cancelledOn, cancelledOn, sql.NullString{}); err != nil {
		t.Fatalf("Cancel: %v", err)
	}
	if err := items.Resubscribe(db, userID, itemID, cancelledOn.AddDate(0, 0, -1)); !errors.Is(err, items.ErrResubscribedBeforeCancel) {
		t.Fatalf("resubscribing before the cancel: got %v, want ErrResubscribedBeforeCancel", err)
	}
	if err := items.Resubscribe(db, userID, itemID, today); err != nil {
		t.Fatalf("Resubscribe: %v", err)
	}

	item := loadItem(t, db, userID, itemID, today)
	if item.Lifecycle != items.LifecycleActive {
		t.Fatalf("lifecycle %q, want active", item.Lifecycle)
	}
	if want := today.AddDate(0, 0, 30).Format("2006-01-02"); item.PredictedNext == nil || *item.PredictedNext != want {
		t.Fatalf("predictedNext %v, want %s", item.PredictedNext, want)
	}
	if len(item.History) != 2 || item.History[0].Date != today.Format("2006-01-02") {
		t.Fatalf("history %+v, want the first renewal plus one logged today", item.History)
	}
	if len(item.Cancellations) != 1 || item.Cancellations[0].ResubscribedOn == nil {
		t.Fatalf("cancellations %+v, want one closed break", item.Cancellations)
	}
}

func TestUndoCancel(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	itemID := createSubscription(t, db, userID, "subscription", today)

	if err := items.UndoCancel(db, userID, itemID); !errors.Is(err, items.ErrNotCancelled) {
		t.Fatalf("UndoCancel with nothing to undo: got %v, want ErrNotCancelled", err)
	}
	if err := items.Cancel(db, userID, itemID, today, today, sql.NullString{String: "Too expensive", Valid: true}); err != nil {
		t.Fatalf("Cancel: %v", err)
	}
	if err := items.UndoCancel(db, userID, itemID); err != nil {
		t.Fatalf("UndoCancel: %v", err)
	}
	item := loadItem(t, db, userID, itemID, today)
	if item.Lifecycle != items.LifecycleActive || len(item.Cancellations) != 0 {
		t.Fatalf("after undo: lifecycle %q, cancellations %+v; want active with none", item.Lifecycle, item.Cancellations)
	}
}
