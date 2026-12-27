package wishes

import (
	"bytes"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/labstack/echo/v5"
)

func (f *fixture) upload(wishID string, body []byte, wantCode int) wishResponse {
	f.t.Helper()
	return f.send(f.svc.Photos.Set, wishID, nil, body, wantCode)
}

// send posts a picture as a form, with any other fields.
func (f *fixture) send(handler func(*echo.Context) error, wishID string, fields map[string]string, body []byte, wantCode int) wishResponse {
	f.t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	for name, value := range fields {
		mw.WriteField(name, value)
	}
	part, _ := mw.CreateFormFile("file", "photo.png")
	part.Write(body)
	mw.Close()
	req := httptest.NewRequest(http.MethodPut, "/", &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	rec := httptest.NewRecorder()
	c := echo.New().NewContext(req, rec)
	c.SetPathValues(echo.PathValues{{Name: "id", Value: wishID}})
	c.Set("userID", f.userID)
	if err := handler(c); err != nil {
		f.t.Fatalf("handler: %v", err)
	}
	if rec.Code != wantCode {
		f.t.Fatalf("status %d, want %d: %s", rec.Code, wantCode, rec.Body.String())
	}
	var w wishResponse
	if wantCode == http.StatusOK {
		json.Unmarshal(rec.Body.Bytes(), &w)
	}
	return w
}

func (f *fixture) serve(wishID, size string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	rec := httptest.NewRecorder()
	c := echo.New().NewContext(req, rec)
	c.SetPathValues(echo.PathValues{{Name: "id", Value: wishID}, {Name: "size", Value: size}})
	c.Set("userID", f.userID)
	f.svc.Photos.Serve(c)
	return rec
}

func samplePNG() []byte {
	img := image.NewRGBA(image.Rect(0, 0, 300, 200))
	for y := range 200 {
		for x := range 300 {
			img.Set(x, y, color.RGBA{uint8(x), uint8(y), 120, 255})
		}
	}
	var buf bytes.Buffer
	png.Encode(&buf, img)
	return buf.Bytes()
}

func TestPhotoLifecycle(t *testing.T) {
	f := newFixture(t)
	w := f.create(`{"name":"Lamp","currency":"PLN"}`)
	id := w.ID.String()
	if w.Photo != nil {
		t.Fatal("a new wish has no photo")
	}

	w = f.upload(id, samplePNG(), http.StatusOK)
	if w.Photo == nil || w.Photo.Width != 300 || w.Photo.Height != 200 || w.Photo.Version == "" {
		t.Fatalf("photo %+v", w.Photo)
	}
	first := w.Photo.Version
	for _, size := range []string{"small", "full"} {
		if rec := f.serve(id, size); rec.Code != 200 || rec.Header().Get("Content-Type") != "image/jpeg" {
			t.Fatalf("%s: %d %s", size, rec.Code, rec.Header().Get("Content-Type"))
		}
	}
	if rec := f.serve(id, "huge"); rec.Code != 400 {
		t.Fatalf("unknown size: %d", rec.Code)
	}

	if w = f.upload(id, samplePNG(), http.StatusOK); w.Photo.Version == first {
		t.Fatal("a replaced photo gets a new version")
	}
	f.upload(id, []byte("not a picture"), http.StatusBadRequest)

	w = f.call(f.svc.Photos.Delete, http.MethodDelete, id, "", http.StatusOK)
	if w.Photo != nil {
		t.Fatal("photo still there after delete")
	}
	if rec := f.serve(id, "small"); rec.Code != 404 {
		t.Fatalf("deleted photo served: %d", rec.Code)
	}
}

func TestPhotoOwnership(t *testing.T) {
	owner, other := newFixture(t), newFixture(t)
	id := owner.create(`{"name":"Lamp","currency":"PLN"}`).ID.String()
	owner.upload(id, samplePNG(), http.StatusOK)

	other.upload(id, samplePNG(), http.StatusNotFound)
	if rec := other.serve(id, "small"); rec.Code != 404 {
		t.Fatalf("another user's photo served: %d", rec.Code)
	}
	other.call(other.svc.Photos.Delete, http.MethodDelete, id, "", http.StatusNotFound)
	if rec := owner.serve(id, "small"); rec.Code != 200 {
		t.Fatal("another user's delete removed the photo")
	}
}

func TestCreateFromPhoto(t *testing.T) {
	f := newFixture(t)
	create := func(wish string, body []byte, wantCode int) wishResponse {
		t.Helper()
		return f.send(f.svc.CreateWish, "", map[string]string{"wish": wish}, body, wantCode)
	}
	w := create(`{"currency":"PLN"}`, samplePNG(), http.StatusOK)
	if w.Name != nil || w.Photo == nil || w.Photo.Width != 300 {
		t.Fatalf("got name %v photo %+v", w.Name, w.Photo)
	}
	id := w.ID.String()

	// Editing it doesn't demand a name; once it has one, it stays named.
	if w = f.call(f.svc.UpdateWish, http.MethodPatch, id, `{"notes":"red"}`, http.StatusOK); w.Name != nil {
		t.Fatalf("name %v", *w.Name)
	}
	f.call(f.svc.UpdateWish, http.MethodPatch, id, `{"name":"Lamp"}`, http.StatusOK)
	f.call(f.svc.UpdateWish, http.MethodPatch, id, `{"notes":"red"}`, http.StatusBadRequest)

	// A bad picture or wish leaves nothing behind.
	create(`{"currency":"PLN"}`, []byte("not a picture"), http.StatusBadRequest)
	create(`{`, samplePNG(), http.StatusBadRequest)
	f.wantOrder("Lamp")
}
