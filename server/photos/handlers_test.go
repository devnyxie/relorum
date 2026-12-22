package photos_test

import (
	"bytes"
	"image"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/devnyxie/relorum/internal/testdb"
	"github.com/devnyxie/relorum/photos"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// The wish endpoints are covered in server/wishes; this checks the item
// table answers the same way.
func TestItemPhotoEndpoints(t *testing.T) {
	db := testdb.Open(t)
	owner, other, itemID := uuid.New(), uuid.New(), uuid.New()
	for _, id := range []uuid.UUID{owner, other} {
		if _, err := db.Exec(`INSERT INTO users (id, email, first_name, last_name, primary_currency) VALUES ($1,$2,'Photo','Test','PLN')`,
			id, "photos-"+id.String()+"@example.invalid"); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { db.Exec(`DELETE FROM users WHERE id = $1`, id) })
	}
	if _, err := db.Exec(`INSERT INTO tracked_items (id, user_id, name, type, created_at, currency) VALUES ($1,$2,'Lamp','durable',now(),'PLN')`, itemID, owner); err != nil {
		t.Fatal(err)
	}
	h := photos.Handlers{DB: db, Table: photos.Items, Respond: func(c *echo.Context, _, _ uuid.UUID) error { return c.NoContent(200) }}

	call := func(handler func(*echo.Context) error, user uuid.UUID, method string, file []byte) int {
		t.Helper()
		var body bytes.Buffer
		mw := multipart.NewWriter(&body)
		part, _ := mw.CreateFormFile("file", "p.png")
		part.Write(file)
		mw.Close()
		req := httptest.NewRequest(method, "/", &body)
		req.Header.Set("Content-Type", mw.FormDataContentType())
		rec := httptest.NewRecorder()
		c := echo.New().NewContext(req, rec)
		c.SetPathValues(echo.PathValues{{Name: "id", Value: itemID.String()}, {Name: "size", Value: "small"}})
		c.Set("userID", user)
		if err := handler(c); err != nil {
			t.Fatal(err)
		}
		return rec.Code
	}
	var pic bytes.Buffer
	png.Encode(&pic, image.NewRGBA(image.Rect(0, 0, 40, 30)))

	call(h.Set, other, http.MethodPut, pic.Bytes())
	if code := call(h.Serve, owner, http.MethodGet, nil); code != 404 {
		t.Fatalf("another user's upload was stored: %d", code)
	}
	if code := call(h.Set, owner, http.MethodPut, pic.Bytes()); code != 200 {
		t.Fatalf("upload: %d", code)
	}
	if code := call(h.Serve, other, http.MethodGet, nil); code != 404 {
		t.Fatalf("served to another user: %d", code)
	}
	call(h.Delete, other, http.MethodDelete, nil)
	if code := call(h.Serve, owner, http.MethodGet, nil); code != 200 {
		t.Fatalf("own photo: %d", code)
	}
	call(h.Delete, owner, http.MethodDelete, nil)
	if code := call(h.Serve, owner, http.MethodGet, nil); code != 404 {
		t.Fatalf("still served after delete: %d", code)
	}
}
