package avatars_test

import (
	"bytes"
	"database/sql"
	"image"
	"image/color"
	"image/png"
	"mime/multipart"
	"net/http/httptest"
	"testing"

	"github.com/devnyxie/relorum/avatars"
	"github.com/devnyxie/relorum/internal/testdb"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

func testUser(t *testing.T, db *sql.DB) uuid.UUID {
	t.Helper()
	id := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO users (id, email, first_name, last_name, primary_currency) VALUES ($1,$2,'Avatar','Test','PLN')`,
		id, "avatar-test-"+id.String()+"@example.invalid",
	); err != nil {
		t.Fatalf("creating test user: %v", err)
	}
	t.Cleanup(func() { db.Exec(`DELETE FROM users WHERE id=$1`, id) })
	return id
}

// upload sends a w x h PNG as the user's picture.
func upload(t *testing.T, svc *avatars.Service, userID uuid.UUID, w, h int) *httptest.ResponseRecorder {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := range h {
		for x := range w {
			img.Set(x, y, color.RGBA{R: 30, G: 120, B: 200, A: 255})
		}
	}
	var pic bytes.Buffer
	png.Encode(&pic, img)
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	part, _ := mw.CreateFormFile("file", "me.png")
	part.Write(pic.Bytes())
	mw.Close()

	req := httptest.NewRequest("PUT", "/users/me/avatar", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	rec := httptest.NewRecorder()
	c := echo.NewContext(req, rec, echo.New())
	c.Set("userID", userID)
	if err := svc.Upload(c); err != nil {
		t.Fatalf("Upload: %v", err)
	}
	return rec
}

func serve(t *testing.T, svc *avatars.Service, viewer, owner uuid.UUID) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	c := echo.NewContext(httptest.NewRequest("GET", "/", nil), rec, echo.New())
	c.Set("userID", viewer)
	c.SetPathValues(echo.PathValues{{Name: "id", Value: owner.String()}})
	if err := svc.Serve(c); err != nil {
		t.Fatalf("Serve: %v", err)
	}
	return rec
}

func TestAvatar_SquareStoredServedToOthersAndRemoved(t *testing.T) {
	db := testdb.Open(t)
	svc := avatars.NewService(db)
	owner, viewer := testUser(t, db), testUser(t, db)

	if rec := upload(t, svc, owner, 600, 300); rec.Code != 200 {
		t.Fatalf("upload status %d: %s", rec.Code, rec.Body)
	}
	rec := serve(t, svc, viewer, owner)
	if rec.Code != 200 || rec.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("serve status %d, type %q", rec.Code, rec.Header().Get("Content-Type"))
	}
	img, err := png.Decode(rec.Body)
	if err != nil {
		t.Fatalf("decoding served picture: %v", err)
	}
	if b := img.Bounds(); b.Dx() != 256 || b.Dy() != 256 {
		t.Fatalf("served %dx%d, want a 256x256 square", b.Dx(), b.Dy())
	}

	upload(t, svc, owner, 64, 64) // replaces, never adds
	var n int
	db.QueryRow(`SELECT count(*) FROM user_avatars WHERE user_id=$1`, owner).Scan(&n)
	if n != 1 {
		t.Fatalf("%d pictures stored, want 1", n)
	}

	c := echo.NewContext(httptest.NewRequest("DELETE", "/", nil), httptest.NewRecorder(), echo.New())
	c.Set("userID", owner)
	if err := svc.Delete(c); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if rec := serve(t, svc, viewer, owner); rec.Code != 404 {
		t.Fatalf("after delete: status %d, want 404", rec.Code)
	}
}
