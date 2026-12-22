package user

import (
	"encoding/json"
	"net/http"
	"testing"
)

func TestUpdatePreferences_ViewSettings(t *testing.T) {
	db := testDB(t)
	s := testService(db)
	userID := testPasswordUser(t, db, uniqueEmail(t))

	patch := func(body string, wantStatus int) Preferences {
		t.Helper()
		c, rec, _ := signedInContext(t, s, userID, http.MethodPatch, body, 0)
		if err := s.UpdatePreferences(c); err != nil {
			t.Fatalf("UpdatePreferences: %v", err)
		}
		if rec.Code != wantStatus {
			t.Fatalf("PATCH %s = %d %s, want %d", body, rec.Code, rec.Body, wantStatus)
		}
		var p Preferences
		if wantStatus == 200 {
			if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil {
				t.Fatal(err)
			}
		}
		return p
	}

	p := patch(`{}`, 200)
	if p.TrackedLayout != "list" || p.TrackedSort != "predicted" || p.TrackedSortDesc || p.WishlistLayout != "gallery" {
		t.Errorf("defaults = %+v", p)
	}

	patch(`{"tracked_sort":"price","tracked_sort_desc":true}`, 200)
	patch(`{"tracked_layout":"spreadsheet"}`, 400)
	p = patch(`{"tracked_layout":"gallery"}`, 200)
	if p.TrackedLayout != "gallery" || p.TrackedSort != "price" || !p.TrackedSortDesc || p.WishlistLayout != "gallery" {
		t.Errorf("a partial change touched the rest: %+v", p)
	}
}
