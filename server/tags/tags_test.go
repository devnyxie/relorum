package tags_test

// Same convention as server/items' tests: a real dev Postgres (server/.env),
// skipped if unreachable, each test on its own throwaway users.

import (
	"database/sql"
	"errors"
	"github.com/devnyxie/relorum/internal/testdb"
	"testing"
	"time"

	"github.com/devnyxie/relorum/tags"
	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib"
)

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	db := testdb.Open(t)
	return db
}

func testUser(t *testing.T, db *sql.DB) uuid.UUID {
	t.Helper()
	userID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO users (id, email, first_name, last_name, primary_currency) VALUES ($1,$2,'Tags','Test','PLN')`,
		userID, "tags-test-"+userID.String()+"@example.invalid",
	); err != nil {
		t.Fatalf("creating test user: %v", err)
	}
	t.Cleanup(func() { db.Exec(`DELETE FROM users WHERE id=$1`, userID) })
	return userID
}

func testItem(t *testing.T, db *sql.DB, userID uuid.UUID, name string) uuid.UUID {
	t.Helper()
	itemID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO tracked_items (id, user_id, name, type, created_at, currency) VALUES ($1,$2,$3,'subscription',$4,'PLN')`,
		itemID, userID, name, time.Now().UTC(),
	); err != nil {
		t.Fatalf("creating test item: %v", err)
	}
	return itemID
}

func TestCreate_NamesAreUniqueIgnoringCaseAndColoursComeFromThePalette(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)

	first, err := tags.Create(db, userID, "  Car  ", "")
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	if first.Name != "Car" {
		t.Errorf("name = %q, want surrounding spaces trimmed to %q", first.Name, "Car")
	}
	second, err := tags.Create(db, userID, "Shared", "")
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	if first.Color == second.Color {
		t.Errorf("two new tags both got %q; each should take the next unused palette colour", first.Color)
	}

	if _, err := tags.Create(db, userID, "car", ""); !errors.Is(err, tags.ErrDuplicateName) {
		t.Errorf("creating %q next to %q: err = %v, want ErrDuplicateName", "car", "Car", err)
	}
	if _, err := tags.Create(db, userID, "Boat", "magenta"); !errors.Is(err, tags.ErrInvalidColor) {
		t.Errorf("unknown colour: err = %v, want ErrInvalidColor", err)
	}
	if _, err := tags.Create(db, userID, "   ", ""); !errors.Is(err, tags.ErrInvalidName) {
		t.Errorf("blank name: err = %v, want ErrInvalidName", err)
	}

	// Another user is free to use the same name.
	if _, err := tags.Create(db, testUser(t, db), "Car", ""); err != nil {
		t.Errorf("same name for a different user: %v", err)
	}
}

func TestFindOrCreate_ReusesAnExistingTagWhateverItsCase(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)

	created, err := tags.Create(db, userID, "Business", "purple")
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	found, err := tags.FindOrCreate(db, userID, "business")
	if err != nil {
		t.Fatalf("FindOrCreate: %v", err)
	}
	if found.ID != created.ID {
		t.Errorf("FindOrCreate(%q) made a new tag instead of reusing %q", "business", "Business")
	}
}

func TestSetForItem_ReplacesTagsAndRejectsAnotherUsersTag(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	itemID := testItem(t, db, userID, "Netflix")

	shared, _ := tags.Create(db, userID, "Shared", "")
	fun, _ := tags.Create(db, userID, "Fun", "")

	if err := tags.SetForItem(db, userID, itemID, []uuid.UUID{shared.ID, fun.ID}); err != nil {
		t.Fatalf("SetForItem: %v", err)
	}
	if err := tags.SetForItem(db, userID, itemID, []uuid.UUID{fun.ID}); err != nil {
		t.Fatalf("SetForItem: %v", err)
	}
	byItem, err := tags.ForItems(db, []uuid.UUID{itemID})
	if err != nil {
		t.Fatalf("ForItems: %v", err)
	}
	if got := byItem[itemID]; len(got) != 1 || got[0].ID != fun.ID {
		t.Errorf("after replacing with just Fun, tags = %+v", got)
	}

	foreign, _ := tags.Create(db, testUser(t, db), "Not yours", "")
	if err := tags.SetForItem(db, userID, itemID, []uuid.UUID{foreign.ID}); !errors.Is(err, tags.ErrNotFound) {
		t.Errorf("tagging with another user's tag: err = %v, want ErrNotFound", err)
	}
}

func TestDelete_RemovesTheTagFromItsItemsAndListCountsThem(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	car, _ := tags.Create(db, userID, "Car", "red")
	for _, name := range []string{"Insurance", "Parking"} {
		if err := tags.SetForItem(db, userID, testItem(t, db, userID, name), []uuid.UUID{car.ID}); err != nil {
			t.Fatalf("SetForItem: %v", err)
		}
	}

	list, err := tags.List(db, userID)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if len(list) != 1 || list[0].ItemCount != 2 {
		t.Fatalf("List = %+v, want one tag on 2 items", list)
	}

	if err := tags.Delete(db, userID, car.ID); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	var links int
	db.QueryRow(`SELECT count(*) FROM item_tags WHERE tag_id=$1`, car.ID).Scan(&links)
	if links != 0 {
		t.Errorf("%d item links survived deleting the tag", links)
	}
	if err := tags.Delete(db, testUser(t, db), car.ID); !errors.Is(err, tags.ErrNotFound) {
		t.Errorf("deleting a tag that isn't yours: err = %v, want ErrNotFound", err)
	}
}

func TestUpdate_RenamesAndRecoloursIndependently(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	tag, _ := tags.Create(db, userID, "Hom", "teal")
	tags.Create(db, userID, "Car", "red")

	name := "Home"
	renamed, err := tags.Update(db, userID, tag.ID, &name, nil)
	if err != nil || renamed.Name != "Home" || renamed.Color != "teal" {
		t.Fatalf("rename: %+v, %v", renamed, err)
	}
	color := "mint"
	recoloured, err := tags.Update(db, userID, tag.ID, nil, &color)
	if err != nil || recoloured.Name != "Home" || recoloured.Color != "mint" {
		t.Fatalf("recolour: %+v, %v", recoloured, err)
	}
	clash := "CAR"
	if _, err := tags.Update(db, userID, tag.ID, &clash, nil); !errors.Is(err, tags.ErrDuplicateName) {
		t.Errorf("renaming onto an existing name: err = %v, want ErrDuplicateName", err)
	}
}
