package user

import (
	"database/sql"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
	"golang.org/x/crypto/bcrypt"
)

func testService(db *sql.DB) *Service {
	return &Service{DB: db, Auth: auth.NewService(db)}
}

// signedInContext builds a request carrying a real session for userID,
// created `age` ago.
func signedInContext(t *testing.T, s *Service, userID uuid.UUID, method, body string, age time.Duration) (*echo.Context, *httptest.ResponseRecorder, string) {
	t.Helper()
	token, err := s.Auth.CreateSession(userID)
	if err != nil {
		t.Fatalf("CreateSession: %v", err)
	}
	if age > 0 {
		if _, err := s.DB.Exec(`UPDATE sessions SET created_at = now() - $1::interval WHERE user_id=$2`, age.String(), userID); err != nil {
			t.Fatalf("ageing session: %v", err)
		}
	}
	req := httptest.NewRequest(method, "/", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.AddCookie(&http.Cookie{Name: auth.CookieName(), Value: token})
	rec := httptest.NewRecorder()
	c := echo.New().NewContext(req, rec)
	c.Set("userID", userID)
	return c, rec, token
}

func setPassword(t *testing.T, db *sql.DB, userID uuid.UUID, password string) {
	t.Helper()
	hash, _ := bcrypt.GenerateFromPassword([]byte(password), bcrypt.MinCost)
	if _, err := db.Exec(`UPDATE users SET password_hash=$1 WHERE id=$2`, string(hash), userID); err != nil {
		t.Fatalf("setting password: %v", err)
	}
}

func TestChangePassword_RequiresCurrentAndSignsOutOtherSessions(t *testing.T) {
	db := testDB(t)
	s := testService(db)
	userID := testPasswordUser(t, db, uniqueEmail(t))
	setPassword(t, db, userID, "old-password")
	if _, err := s.Auth.CreateSession(userID); err != nil { // another device
		t.Fatalf("CreateSession: %v", err)
	}

	c, rec, _ := signedInContext(t, s, userID, http.MethodPut, `{"current_password":"wrong","new_password":"new-password-2"}`, 0)
	if err := s.ChangePassword(c); err != nil || rec.Code != 403 {
		t.Fatalf("wrong current password: want 403, got %d (%v)", rec.Code, err)
	}

	c, rec, _ = signedInContext(t, s, userID, http.MethodPut, `{"current_password":"old-password","new_password":"new-password-2"}`, 0)
	if err := s.ChangePassword(c); err != nil || rec.Code != 204 {
		t.Fatalf("correct current password: want 204, got %d (%v)", rec.Code, err)
	}
	var sessions int
	if err := db.QueryRow(`SELECT count(*) FROM sessions WHERE user_id=$1`, userID).Scan(&sessions); err != nil {
		t.Fatal(err)
	}
	if sessions != 1 {
		t.Fatalf("expected only the changing session to survive, got %d", sessions)
	}
	if err := s.checkPassword(userID, "new-password-2", true); err != nil {
		t.Fatalf("new password doesn't verify: %v", err)
	}
}

func TestConfirmDeletion(t *testing.T) {
	db := testDB(t)
	s := testService(db)

	t.Run("email must match", func(t *testing.T) {
		userID := testPasswordUser(t, db, uniqueEmail(t))
		setPassword(t, db, userID, "pw-12345678")
		c, _, _ := signedInContext(t, s, userID, http.MethodDelete, "", 0)
		if err := s.ConfirmDeletion(c, "someone@else.com", "pw-12345678"); !errors.Is(err, ErrEmailMismatch) {
			t.Fatalf("want ErrEmailMismatch, got %v", err)
		}
	})

	t.Run("password account needs the right password", func(t *testing.T) {
		email := uniqueEmail(t)
		userID := testPasswordUser(t, db, email)
		setPassword(t, db, userID, "pw-12345678")
		c, _, _ := signedInContext(t, s, userID, http.MethodDelete, "", 0)
		if err := s.ConfirmDeletion(c, strings.ToUpper(email), "nope"); !errors.Is(err, ErrWrongPassword) {
			t.Fatalf("want ErrWrongPassword, got %v", err)
		}
		if err := s.ConfirmDeletion(c, email, "pw-12345678"); err != nil {
			t.Fatalf("want ok, got %v", err)
		}
	})

	t.Run("OAuth-only account needs a recent sign-in", func(t *testing.T) {
		email := uniqueEmail(t)
		userID := testPasswordUser(t, db, email)
		if _, err := db.Exec(`UPDATE users SET password_hash=NULL WHERE id=$1`, userID); err != nil {
			t.Fatal(err)
		}
		stale, _, _ := signedInContext(t, s, userID, http.MethodDelete, "", time.Hour)
		if err := s.ConfirmDeletion(stale, email, ""); !errors.Is(err, ErrReauthRequired) {
			t.Fatalf("stale session: want ErrReauthRequired, got %v", err)
		}
		fresh, _, _ := signedInContext(t, s, userID, http.MethodDelete, "", 0)
		if err := s.ConfirmDeletion(fresh, email, ""); err != nil {
			t.Fatalf("fresh session: want ok, got %v", err)
		}
	})
}
