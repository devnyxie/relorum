package items_test

import (
	"errors"
	"testing"
	"time"

	"github.com/devnyxie/relorum/items"
)

func TestMarkViewed_SurfacesOnLoadedItem(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	itemID := testItem(t, db, userID)

	at := time.Date(2026, 10, 16, 12, 0, 0, 0, time.UTC)
	if err := items.MarkViewed(db, userID, itemID, at); err != nil {
		t.Fatalf("MarkViewed: %v", err)
	}

	loaded, err := items.LoadSingleItem(db, at, userID, itemID)
	if err != nil {
		t.Fatalf("LoadSingleItem: %v", err)
	}
	if loaded.LastViewedAt == nil || *loaded.LastViewedAt != "2026-10-16T12:00:00Z" {
		t.Fatalf("expected lastViewedAt 2026-10-16T12:00:00Z, got %+v", loaded)
	}
}

func TestMarkViewed_OtherUsersItemNotFound(t *testing.T) {
	db := testDB(t)
	owner := testUser(t, db)
	stranger := testUser(t, db)
	itemID := testItem(t, db, owner)

	if err := items.MarkViewed(db, stranger, itemID, time.Now()); !errors.Is(err, items.ErrNotFound) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}

func TestSetPinned_KeepsOriginalPlaceAndUnpins(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	itemID := testItem(t, db, userID)

	first := time.Date(2026, 10, 1, 9, 0, 0, 0, time.UTC)
	if err := items.SetPinned(db, userID, itemID, true, first); err != nil {
		t.Fatalf("SetPinned: %v", err)
	}
	if err := items.SetPinned(db, userID, itemID, true, first.Add(time.Hour)); err != nil {
		t.Fatalf("SetPinned again: %v", err)
	}
	loaded, err := items.LoadSingleItem(db, first, userID, itemID)
	if err != nil {
		t.Fatalf("LoadSingleItem: %v", err)
	}
	if loaded.PinnedAt == nil || *loaded.PinnedAt != "2026-10-01T09:00:00Z" {
		t.Fatalf("expected re-pin to keep 2026-10-01T09:00:00Z, got %v", loaded.PinnedAt)
	}

	if err := items.SetPinned(db, userID, itemID, false, first); err != nil {
		t.Fatalf("unpin: %v", err)
	}
	loaded, err = items.LoadSingleItem(db, first, userID, itemID)
	if err != nil {
		t.Fatalf("LoadSingleItem: %v", err)
	}
	if loaded.PinnedAt != nil {
		t.Fatalf("expected unpinned, got %v", *loaded.PinnedAt)
	}
}
