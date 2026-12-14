package items_test

import (
	"database/sql"
	"errors"
	"testing"
	"time"

	"github.com/devnyxie/relorum/items"
	"github.com/google/uuid"
)

func day(t time.Time) string { return t.Format("2006-01-02") }

func ptr(t time.Time) *time.Time { return &t }

// createCadence makes a subscription or obligation paid 10 days ago, due
// every 30 days.
func createCadence(t *testing.T, db *sql.DB, userID uuid.UUID, itemType string, today time.Time) uuid.UUID {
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

func wantState(t *testing.T, item *items.Item, lifecycle string, next *time.Time) {
	t.Helper()
	got := "none"
	if item.PredictedNext != nil {
		got = *item.PredictedNext
	}
	want := "none"
	if next != nil {
		want = day(*next)
	}
	if item.Lifecycle != lifecycle || got != want {
		t.Fatalf("lifecycle %q, next due %s; want %q, %s", item.Lifecycle, got, lifecycle, want)
	}
}

func TestEnd_CancelledSubscriptionExpectsNothing(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	itemID := createCadence(t, db, userID, "subscription", today)
	renewal := today.AddDate(0, 0, 20)

	wantState(t, loadItem(t, db, userID, itemID, today), items.LifecycleActive, &renewal)

	// "Paid until" the renewal day itself, as providers often put it: that
	// renewal still isn't coming.
	if err := items.End(db, userID, itemID, items.EndingInput{EndsOn: renewal, CancelledOn: ptr(today)}, today); err != nil {
		t.Fatalf("End: %v", err)
	}
	wantState(t, loadItem(t, db, userID, itemID, today), items.LifecycleEnding, nil)
	wantState(t, loadItem(t, db, userID, itemID, renewal), items.LifecycleEnding, nil)
	wantState(t, loadItem(t, db, userID, itemID, renewal.AddDate(0, 0, 1)), items.LifecycleEnded, nil)

	if err := items.End(db, userID, itemID, items.EndingInput{EndsOn: renewal}, today); !errors.Is(err, items.ErrAlreadyEnding) {
		t.Fatalf("second End: got %v, want ErrAlreadyEnding", err)
	}
	if _, err := items.CadenceLogEvent(db, userID, itemID, renewal.AddDate(0, 0, 5), nil, sql.NullString{}, renewal.AddDate(0, 0, 5)); !errors.Is(err, items.ErrEnded) {
		t.Fatalf("renewal after the end: got %v, want ErrEnded", err)
	}
}

func TestEnd_LoanIsDueUntilItsLastPayment(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	itemID := createCadence(t, db, userID, "obligation", today)
	next := today.AddDate(0, 0, 20)
	last := next.AddDate(0, 0, 30)

	if err := items.End(db, userID, itemID, items.EndingInput{EndsOn: last, PaidOff: true}, today); err != nil {
		t.Fatalf("End: %v", err)
	}
	item := loadItem(t, db, userID, itemID, today)
	wantState(t, item, items.LifecycleActive, &next)
	if len(item.Endings) != 1 || !item.Endings[0].PaidOff || !item.Endings[0].Open {
		t.Fatalf("endings %+v, want one open, paid off", item.Endings)
	}

	price := 10.99
	for _, on := range []time.Time{next, last} {
		if _, err := items.CadenceLogEvent(db, userID, itemID, on, &price, sql.NullString{}, on); err != nil {
			t.Fatalf("paying on %s: %v", day(on), err)
		}
	}
	// The last one paid: nothing more is due, and it's over after that day.
	wantState(t, loadItem(t, db, userID, itemID, last), items.LifecycleEnding, nil)
	wantState(t, loadItem(t, db, userID, itemID, last.AddDate(0, 0, 1)), items.LifecycleEnded, nil)
}

func TestEnd_PausedComesBackOnItsDay(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	itemID := createCadence(t, db, userID, "subscription", today)
	endsOn := today.AddDate(0, 0, 5)
	resumes := today.AddDate(0, 2, 0)

	if err := items.End(db, userID, itemID, items.EndingInput{EndsOn: endsOn, ResumesOn: &resumes, CancelledOn: ptr(today)}, today); err != nil {
		t.Fatalf("End: %v", err)
	}
	wantState(t, loadItem(t, db, userID, itemID, today), items.LifecycleEnding, &resumes)
	wantState(t, loadItem(t, db, userID, itemID, endsOn.AddDate(0, 0, 1)), items.LifecyclePaused, &resumes)
	item := loadItem(t, db, userID, itemID, resumes)
	wantState(t, item, items.LifecycleActive, &resumes)
	if item.Endings[0].Open {
		t.Fatal("the pause is still open on the day it resumes")
	}
}

func TestEnd_ConsumableKeepsItsLastRestock(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	itemID, err := items.StockCreate(db, userID, "consumable", "Lenses", "PLN", sql.NullString{}, nil, 20, 30, today, "auto")
	if err != nil {
		t.Fatalf("StockCreate: %v", err)
	}
	restock := today.AddDate(0, 0, 30)
	wantState(t, loadItem(t, db, userID, itemID, today), items.LifecycleActive, &restock)

	// A course that ends after the next restock: that one's still coming.
	courseEnd := today.AddDate(0, 0, 40)
	if err := items.End(db, userID, itemID, items.EndingInput{EndsOn: courseEnd}, today); err != nil {
		t.Fatalf("End: %v", err)
	}
	wantState(t, loadItem(t, db, userID, itemID, today), items.LifecycleActive, &restock)
	if err := items.StockAddPurchase(db, userID, itemID, courseEnd.AddDate(0, 0, 1), nil, sql.NullString{}, 1); !errors.Is(err, items.ErrEnded) {
		t.Fatalf("buying after the end: got %v, want ErrEnded", err)
	}
}

func TestEnd_RulesOfEachKind(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	sub := createCadence(t, db, userID, "subscription", today)
	bill := createCadence(t, db, userID, "obligation", today)

	if err := items.End(db, userID, sub, items.EndingInput{EndsOn: today, PaidOff: true}, today); !errors.Is(err, items.ErrPaidOffType) {
		t.Fatalf("paying off a subscription: got %v, want ErrPaidOffType", err)
	}
	if err := items.End(db, userID, bill, items.EndingInput{EndsOn: today, CancelledOn: ptr(today)}, today); !errors.Is(err, items.ErrCancelledType) {
		t.Fatalf("cancelling a bill: got %v, want ErrCancelledType", err)
	}
	if err := items.End(db, userID, bill, items.EndingInput{EndsOn: today, ResumesOn: ptr(today)}, today); !errors.Is(err, items.ErrResumeBeforeEnd) {
		t.Fatalf("resuming on the last day: got %v, want ErrResumeBeforeEnd", err)
	}
	// The schema refuses what the code would, whatever the path.
	if _, err := db.Exec(`INSERT INTO item_endings (item_id, item_type, ends_on, paid_off) VALUES ($1, 'subscription', $2, true)`, sub, today); err == nil {
		t.Fatal("a paid-off subscription was stored")
	}
	if _, err := db.Exec(`INSERT INTO item_endings (item_id, item_type, ends_on) VALUES ($1, 'obligation', $2)`, sub, today); err == nil {
		t.Fatal("an ending of the wrong type was stored")
	}
}

func TestEnd_StretchesNeverOverlap(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	itemID := createCadence(t, db, userID, "subscription", today)
	past := today.AddDate(0, -3, 0)

	if err := items.End(db, userID, itemID, items.EndingInput{EndsOn: past, ResumesOn: ptr(past.AddDate(0, 1, 0))}, today); err != nil {
		t.Fatalf("a past pause: %v", err)
	}
	// Ending again inside that pause is refused; after it, fine.
	if err := items.End(db, userID, itemID, items.EndingInput{EndsOn: past.AddDate(0, 0, 10)}, today); !errors.Is(err, items.ErrOverlap) {
		t.Fatalf("ending inside a past pause: got %v, want ErrOverlap", err)
	}
	if err := items.End(db, userID, itemID, items.EndingInput{EndsOn: today.AddDate(0, 0, 3)}, today); err != nil {
		t.Fatalf("ending after it: %v", err)
	}
	if got := len(loadItem(t, db, userID, itemID, today).Endings); got != 2 {
		t.Fatalf("%d endings, want 2", got)
	}
}

func TestResume_ManualSubscriptionLogsRenewal(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	itemID := createCadence(t, db, userID, "subscription", today)
	endsOn := today.AddDate(0, 0, -5)

	if err := items.End(db, userID, itemID, items.EndingInput{EndsOn: endsOn, CancelledOn: ptr(endsOn)}, today); err != nil {
		t.Fatalf("End: %v", err)
	}
	if err := items.Resume(db, userID, itemID, endsOn, today); !errors.Is(err, items.ErrResumeBeforeEnd) {
		t.Fatalf("resuming on the last day: got %v, want ErrResumeBeforeEnd", err)
	}
	if err := items.Resume(db, userID, itemID, today, today); err != nil {
		t.Fatalf("Resume: %v", err)
	}
	item := loadItem(t, db, userID, itemID, today)
	next := today.AddDate(0, 0, 30)
	wantState(t, item, items.LifecycleActive, &next)
	if len(item.History) != 2 || item.History[0].Date != day(today) {
		t.Fatalf("history %+v, want the first renewal plus one logged today", item.History)
	}
	if len(item.Endings) != 1 || item.Endings[0].Open {
		t.Fatalf("endings %+v, want one closed break", item.Endings)
	}
}

func TestChangeAndRemoveEnding(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	itemID := createCadence(t, db, userID, "obligation", today)

	if err := items.RemoveEnding(db, userID, itemID, today); !errors.Is(err, items.ErrNotEnding) {
		t.Fatalf("removing nothing: got %v, want ErrNotEnding", err)
	}
	if err := items.End(db, userID, itemID, items.EndingInput{EndsOn: today.AddDate(1, 0, 0), PaidOff: true}, today); err != nil {
		t.Fatalf("End: %v", err)
	}
	moved := today.AddDate(0, 6, 0)
	if err := items.ChangeEnding(db, userID, itemID, items.EndingInput{EndsOn: moved, PaidOff: true}, today); err != nil {
		t.Fatalf("ChangeEnding: %v", err)
	}
	if got := loadItem(t, db, userID, itemID, today).Endings[0].EndsOn; got != day(moved) {
		t.Fatalf("ends on %s, want %s", got, day(moved))
	}
	if err := items.RemoveEnding(db, userID, itemID, today); err != nil {
		t.Fatalf("RemoveEnding: %v", err)
	}
	if item := loadItem(t, db, userID, itemID, today); len(item.Endings) != 0 || item.Lifecycle != items.LifecycleActive {
		t.Fatalf("after removing: %+v, %q", item.Endings, item.Lifecycle)
	}
}

// Payments drift off the contract's dates: a last payment predicted a day
// after the date the user gave is still the last payment. A bill stopped
// early gets no such slack - next month's rent isn't coming.
func TestEnd_PaidOffAllowsDriftStoppedDoesNot(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	next := today.AddDate(0, 0, 20)

	loan := createCadence(t, db, userID, "obligation", today)
	if err := items.End(db, userID, loan, items.EndingInput{EndsOn: next.AddDate(0, 0, -1), PaidOff: true}, today); err != nil {
		t.Fatalf("End loan: %v", err)
	}
	wantState(t, loadItem(t, db, userID, loan, today), items.LifecycleActive, &next)
	price := 10.99
	if _, err := items.CadenceLogEvent(db, userID, loan, next, &price, sql.NullString{}, next); err != nil {
		t.Fatalf("logging the drifted last payment: %v", err)
	}

	rent := createCadence(t, db, userID, "obligation", today)
	if err := items.End(db, userID, rent, items.EndingInput{EndsOn: next.AddDate(0, 0, -1)}, today); err != nil {
		t.Fatalf("End rent: %v", err)
	}
	wantState(t, loadItem(t, db, userID, rent, today), items.LifecycleEnding, nil)
}
