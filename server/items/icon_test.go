package items_test

import (
	"database/sql"
	"testing"
	"time"

	"github.com/devnyxie/relorum/items"
	"github.com/google/uuid"
)

// testItem creates a throwaway manually-tracked consumable item for
// userID, cascading away with the user (see testUser).
func testItem(t *testing.T, db *sql.DB, userID uuid.UUID) uuid.UUID {
	t.Helper()
	itemID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO tracked_items (id, user_id, name, type, category, created_at) VALUES ($1,$2,'Test Item','consumable','Household',$3)`,
		itemID, userID, time.Now().UTC(),
	); err != nil {
		t.Fatalf("creating test item: %v", err)
	}
	if _, err := db.Exec(
		`INSERT INTO item_stock_profiles (item_id, interval_min_days, interval_max_days, last_logged, predicted_next) VALUES ($1,7,14,now(),now())`,
		itemID,
	); err != nil {
		t.Fatalf("creating test item stock profile: %v", err)
	}
	return itemID
}

func testCustomIcon(t *testing.T, db *sql.DB, userID uuid.UUID) uuid.UUID {
	t.Helper()
	id := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO custom_icons (id, user_id, width, height, created_at) VALUES ($1,$2,64,64,now())`,
		id, userID,
	); err != nil {
		t.Fatalf("creating test custom icon: %v", err)
	}
	return id
}

func TestSetIcon_CatalogKeyPersists(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	itemID := testItem(t, db, userID)

	err := items.SetIcon(db, userID, itemID,
		sql.NullString{String: "brand:netflix", Valid: true}, uuid.NullUUID{})
	if err != nil {
		t.Fatalf("SetIcon: %v", err)
	}

	row, err := items.LoadOwned(db, userID, itemID)
	if err != nil {
		t.Fatalf("LoadOwned: %v", err)
	}
	if !row.IconKey.Valid || row.IconKey.String != "brand:netflix" {
		t.Fatalf("expected icon_key %q, got %+v", "brand:netflix", row.IconKey)
	}
	if row.CustomIconID.Valid {
		t.Fatalf("expected custom_icon_id to stay unset")
	}
}

func TestSetIcon_BothFieldsSetConflicts(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	itemID := testItem(t, db, userID)
	customIconID := testCustomIcon(t, db, userID)

	err := items.SetIcon(db, userID, itemID,
		sql.NullString{String: "brand:netflix", Valid: true},
		uuid.NullUUID{UUID: customIconID, Valid: true})
	if err != items.ErrIconConflict {
		t.Fatalf("expected ErrIconConflict, got %v", err)
	}
}

func TestSetIcon_CustomIconOwnedByAnotherUserNotFound(t *testing.T) {
	db := testDB(t)
	ownerID := testUser(t, db)
	otherUserID := testUser(t, db)
	itemID := testItem(t, db, otherUserID)
	customIconID := testCustomIcon(t, db, ownerID)

	err := items.SetIcon(db, otherUserID, itemID,
		sql.NullString{}, uuid.NullUUID{UUID: customIconID, Valid: true})
	if err != items.ErrCustomIconNotFound {
		t.Fatalf("expected ErrCustomIconNotFound, got %v", err)
	}
}

func TestSetIcon_InvalidKeyFormatRejected(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	itemID := testItem(t, db, userID)

	err := items.SetIcon(db, userID, itemID,
		sql.NullString{String: "not a valid key", Valid: true}, uuid.NullUUID{})
	if err != items.ErrInvalidIconKey {
		t.Fatalf("expected ErrInvalidIconKey, got %v", err)
	}
}

func TestSetIcon_ClearingResetsToAutoDerived(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	itemID := testItem(t, db, userID)

	if err := items.SetIcon(db, userID, itemID,
		sql.NullString{String: "brand:netflix", Valid: true}, uuid.NullUUID{}); err != nil {
		t.Fatalf("SetIcon (set): %v", err)
	}
	if err := items.SetIcon(db, userID, itemID, sql.NullString{}, uuid.NullUUID{}); err != nil {
		t.Fatalf("SetIcon (clear): %v", err)
	}

	row, err := items.LoadOwned(db, userID, itemID)
	if err != nil {
		t.Fatalf("LoadOwned: %v", err)
	}
	if row.IconKey.Valid || row.CustomIconID.Valid {
		t.Fatalf("expected both icon fields cleared, got %+v / %+v", row.IconKey, row.CustomIconID)
	}
}
