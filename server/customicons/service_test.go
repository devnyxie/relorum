package customicons_test

import (
	"bytes"
	"database/sql"
	"github.com/devnyxie/relorum/internal/testdb"
	"image"
	"image/color"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/devnyxie/relorum/customicons"
	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/labstack/echo/v5"
)

// newAuthedContext builds an *echo.Context for req/rec with userID already
// set the way auth.Service.RequireAuth would set it after validating a
// real session cookie - these tests exercise customicons.Service directly,
// below the auth middleware, the same way items package tests call domain
// functions directly below server/items.go's HTTP layer.
func newAuthedContext(req *http.Request, rec *httptest.ResponseRecorder, userID uuid.UUID) *echo.Context {
	// The *echo.Echo option matters: Context.JSON reaches through c.echo for
	// its JSONSerializer, which is nil (and panics) without it.
	c := echo.NewContext(req, rec, echo.New())
	c.Set("userID", userID)
	return c
}

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	db := testdb.Open(t)
	return db
}

func testUser(t *testing.T, db *sql.DB) uuid.UUID {
	t.Helper()
	userID := uuid.New()
	_, err := db.Exec(
		`INSERT INTO users (id, email, first_name, last_name, primary_currency) VALUES ($1,$2,'CustomIcons','Test','PLN')`,
		userID, "customicons-test-"+userID.String()+"@example.invalid",
	)
	if err != nil {
		t.Fatalf("creating test user: %v", err)
	}
	t.Cleanup(func() {
		if _, err := db.Exec(`DELETE FROM users WHERE id=$1`, userID); err != nil {
			t.Errorf("cleaning up test user: %v", err)
		}
	})
	return userID
}

// testPNGUpload builds a minimal multipart/form-data request body with a
// tiny real PNG under field "file", so DecodeAndResize has something valid
// to decode.
func testPNGUpload(t *testing.T) (contentType string, body *bytes.Buffer) {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 40, 20))
	for y := 0; y < 20; y++ {
		for x := 0; x < 40; x++ {
			img.Set(x, y, color.RGBA{R: 200, G: 50, B: 50, A: 255})
		}
	}
	var pngBuf bytes.Buffer
	if err := png.Encode(&pngBuf, img); err != nil {
		t.Fatalf("encoding test png: %v", err)
	}

	body = &bytes.Buffer{}
	writer := multipart.NewWriter(body)
	part, err := writer.CreateFormFile("file", "icon.png")
	if err != nil {
		t.Fatalf("creating form file: %v", err)
	}
	if _, err := part.Write(pngBuf.Bytes()); err != nil {
		t.Fatalf("writing form file: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("closing multipart writer: %v", err)
	}
	return writer.FormDataContentType(), body
}

func TestUpload_ResizesStoresAndReturnsMetadata(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	svc := customicons.NewService(db)

	contentType, body := testPNGUpload(t)
	req := httptest.NewRequest("POST", "/custom-icons", body)
	req.Header.Set("Content-Type", contentType)
	rec := httptest.NewRecorder()
	c := newAuthedContext(req, rec, userID)

	if err := svc.Upload(c); err != nil {
		t.Fatalf("Upload: %v", err)
	}
	if rec.Code != 200 {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var count int
	if err := db.QueryRow(`SELECT count(*) FROM custom_icons WHERE user_id=$1`, userID).Scan(&count); err != nil {
		t.Fatalf("querying custom_icons: %v", err)
	}
	if count != 1 {
		t.Fatalf("expected 1 custom_icons row, got %d", count)
	}

	var stored []byte
	if err := db.QueryRow(`SELECT png FROM custom_icons WHERE user_id=$1`, userID).Scan(&stored); err != nil {
		t.Fatalf("querying stored image: %v", err)
	}
	if _, err := png.Decode(bytes.NewReader(stored)); err != nil {
		t.Fatalf("stored image isn't a PNG: %v", err)
	}
}

func TestServeImage_404sForAnotherUsersIcon(t *testing.T) {
	db := testDB(t)
	ownerID := testUser(t, db)
	otherID := testUser(t, db)
	svc := customicons.NewService(db)

	id := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO custom_icons (id, user_id, width, height, png, created_at) VALUES ($1,$2,10,10,'fake-png-bytes',now())`,
		id, ownerID,
	); err != nil {
		t.Fatalf("inserting test custom_icons row: %v", err)
	}

	req := httptest.NewRequest("GET", "/custom-icons/"+id.String()+"/image", nil)
	rec := httptest.NewRecorder()
	c := newAuthedContext(req, rec, otherID)
	c.SetPathValues(echo.PathValues{{Name: "id", Value: id.String()}})

	if err := svc.ServeImage(c); err != nil {
		t.Fatalf("ServeImage: %v", err)
	}
	if rec.Code != 404 {
		t.Fatalf("expected 404 for another user's icon, got %d", rec.Code)
	}
}

func TestDelete_RemovesTheIcon(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	svc := customicons.NewService(db)

	id := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO custom_icons (id, user_id, width, height, png, created_at) VALUES ($1,$2,10,10,'fake-png-bytes',now())`,
		id, userID,
	); err != nil {
		t.Fatalf("inserting test custom_icons row: %v", err)
	}

	req := httptest.NewRequest("DELETE", "/custom-icons/"+id.String(), nil)
	rec := httptest.NewRecorder()
	c := newAuthedContext(req, rec, userID)
	c.SetPathValues(echo.PathValues{{Name: "id", Value: id.String()}})

	if err := svc.Delete(c); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if rec.Code != 200 {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	var count int
	if err := db.QueryRow(`SELECT count(*) FROM custom_icons WHERE id=$1`, id).Scan(&count); err != nil {
		t.Fatalf("querying custom_icons: %v", err)
	}
	if count != 0 {
		t.Fatalf("expected custom_icons row to be deleted")
	}
}
