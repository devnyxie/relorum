package user

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/devnyxie/relorum/auth"
	"github.com/labstack/echo/v5"
)

// A stale cookie from a parent-domain setup arrives first; the live one
// after it must still sign the request in.
func TestRequireAuth_SkipsStaleSessionCookie(t *testing.T) {
	db := testDB(t)
	s := testService(db)
	userID := testPasswordUser(t, db, uniqueEmail(t))
	token, err := s.Auth.CreateSession(userID)
	if err != nil {
		t.Fatalf("CreateSession: %v", err)
	}
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.AddCookie(&http.Cookie{Name: auth.CookieName(), Value: "stale-token"})
	req.AddCookie(&http.Cookie{Name: auth.CookieName(), Value: token})
	rec := httptest.NewRecorder()
	c := echo.New().NewContext(req, rec)

	reached := false
	err = s.Auth.RequireAuth(func(c *echo.Context) error {
		reached = true
		if got := auth.UserIDFromContext(c); got != userID {
			t.Errorf("signed in as %v, want %v", got, userID)
		}
		return nil
	})(c)
	if err != nil || !reached {
		t.Fatalf("not signed in: err=%v status=%d", err, rec.Code)
	}
	if got := s.Auth.SessionToken(c); got != token {
		t.Errorf("SessionToken = %q, want the live token", got)
	}
}
