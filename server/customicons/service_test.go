package customicons_test

// Unlike items_test.go's integration tests (real dev Postgres, skip if
// unreachable), these run against the in-memory Store fake below - no
// MinIO container needed. That's the payoff of customicons owning its own
// narrow Store interface instead of depending on *minio.Client directly:
// Upload/ServeImage/Delete's actual logic (decode, resize, key-by-id,
// ownership scoping) is unit-testable in isolation. DB access still needs
// real Postgres, so these still call testDB/testUser from items_test.go's
// package - but customicons_test only needs a *sql.DB, not the items
// package's domain logic, so there's no import cycle.

import (
	"bytes"
	"context"
	"database/sql"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"sync"
	"testing"

	"github.com/devnyxie/relorum/customicons"
	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/joho/godotenv"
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

// fakeStore is an in-memory customicons.Store - the second adapter that
// makes the Store interface a real seam rather than a hypothetical one.
type fakeStore struct {
	mu      sync.Mutex
	objects map[string][]byte
}

func newFakeStore() *fakeStore {
	return &fakeStore{objects: map[string][]byte{}}
}

func (s *fakeStore) Put(ctx context.Context, key string, data []byte, contentType string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.objects[key] = append([]byte(nil), data...)
	return nil
}

func (s *fakeStore) Get(ctx context.Context, key string) (io.ReadCloser, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	data, ok := s.objects[key]
	if !ok {
		return nil, fmt.Errorf("object %q not found", key)
	}
	return io.NopCloser(bytes.NewReader(data)), nil
}

func (s *fakeStore) Delete(ctx context.Context, key string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.objects, key)
	return nil
}

func (s *fakeStore) has(key string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, ok := s.objects[key]
	return ok
}

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	_ = godotenv.Load("../.env")
	user := os.Getenv("POSTGRES_USER")
	pass := os.Getenv("POSTGRES_PASSWORD")
	port := os.Getenv("POSTGRES_PORT")
	name := os.Getenv("POSTGRES_DB")
	host := os.Getenv("POSTGRES_HOST")
	if user == "" || pass == "" || port == "" || name == "" || host == "" {
		t.Skip("Postgres connection env vars not set (see server/.env) - skipping integration test")
	}
	dsn := fmt.Sprintf("postgres://%s:%s@%s:%s/%s?sslmode=disable", user, pass, host, port, name)
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatalf("sql.Open: %v", err)
	}
	if err := db.Ping(); err != nil {
		t.Skipf("Postgres not reachable at %s:%s - skipping integration test (%v)", host, port, err)
	}
	t.Cleanup(func() { db.Close() })
	return db
}

func testUser(t *testing.T, db *sql.DB) uuid.UUID {
	t.Helper()
	userID := uuid.New()
	_, err := db.Exec(
		`INSERT INTO users (id, username, email, first_name, last_name, primary_currency) VALUES ($1,$2,$3,'CustomIcons','Test','PLN')`,
		userID, "customicons-test-"+userID.String(), "customicons-test-"+userID.String()+"@example.invalid",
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
	store := newFakeStore()
	svc := customicons.NewService(db, store)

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

	var id uuid.UUID
	if err := db.QueryRow(`SELECT id FROM custom_icons WHERE user_id=$1`, userID).Scan(&id); err != nil {
		t.Fatalf("querying inserted row id: %v", err)
	}
	if !store.has(id.String() + ".png") {
		t.Fatalf("expected object %q in fake store", id.String()+".png")
	}
}

func TestServeImage_404sForAnotherUsersIcon(t *testing.T) {
	db := testDB(t)
	ownerID := testUser(t, db)
	otherID := testUser(t, db)
	store := newFakeStore()
	svc := customicons.NewService(db, store)

	id := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO custom_icons (id, user_id, width, height, created_at) VALUES ($1,$2,10,10,now())`,
		id, ownerID,
	); err != nil {
		t.Fatalf("inserting test custom_icons row: %v", err)
	}
	if err := store.Put(context.Background(), id.String()+".png", []byte("fake-png-bytes"), "image/png"); err != nil {
		t.Fatalf("seeding fake store: %v", err)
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

func TestDelete_RemovesObjectAndRow(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	store := newFakeStore()
	svc := customicons.NewService(db, store)

	id := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO custom_icons (id, user_id, width, height, created_at) VALUES ($1,$2,10,10,now())`,
		id, userID,
	); err != nil {
		t.Fatalf("inserting test custom_icons row: %v", err)
	}
	if err := store.Put(context.Background(), id.String()+".png", []byte("fake-png-bytes"), "image/png"); err != nil {
		t.Fatalf("seeding fake store: %v", err)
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
	if store.has(id.String() + ".png") {
		t.Fatalf("expected object to be removed from store")
	}
	var count int
	if err := db.QueryRow(`SELECT count(*) FROM custom_icons WHERE id=$1`, id).Scan(&count); err != nil {
		t.Fatalf("querying custom_icons: %v", err)
	}
	if count != 0 {
		t.Fatalf("expected custom_icons row to be deleted")
	}
}
