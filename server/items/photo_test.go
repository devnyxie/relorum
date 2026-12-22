package items_test

import (
	"testing"
	"time"

	"github.com/devnyxie/relorum/items"
)

func TestItemPhotoShowsAndGoesWithTheItem(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	itemID, plainID := testItem(t, db, userID), testItem(t, db, userID)
	if _, err := db.Exec(
		`INSERT INTO item_photos (item_id, width, height, tint, plain, full_jpeg, small_jpeg) VALUES ($1, 300, 200, '#aabbcc', true, 'f', 's')`,
		itemID,
	); err != nil {
		t.Fatal(err)
	}

	item, err := items.LoadSingleItem(db, time.Now(), userID, itemID)
	if err != nil {
		t.Fatal(err)
	}
	if p := item.Photo; p == nil || p.Width != 300 || p.Height != 200 || p.Tint != "#aabbcc" || !p.Plain || p.Version == "" {
		t.Fatalf("photo %+v", p)
	}
	if other, err := items.LoadSingleItem(db, time.Now(), userID, plainID); err != nil || other.Photo != nil {
		t.Fatalf("an item without a photo: %+v, %v", other, err)
	}

	if err := items.Delete(db, userID, itemID); err != nil {
		t.Fatal(err)
	}
	var left int
	db.QueryRow(`SELECT count(*) FROM item_photos WHERE item_id = $1`, itemID).Scan(&left)
	if left != 0 {
		t.Fatal("the photo outlived its item")
	}
}
