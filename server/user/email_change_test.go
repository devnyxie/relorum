package user

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

func changeEmailBody(email, password string) string {
	b, _ := json.Marshal(changeEmailRequest{Email: email, Password: password})
	return string(b)
}

func TestChangeEmail_CodeToNewAddressThenNoticeToOld(t *testing.T) {
	svc, mailer := mailingService(t)
	old := uniqueEmail(t)
	userID := testPasswordUser(t, svc.DB, old)
	setPassword(t, svc.DB, userID, "the-password")
	next := uniqueEmail(t)

	c, rec, _ := signedInContext(t, svc, userID, http.MethodPost, changeEmailBody(next, "the-password"), 0)
	if err := svc.ChangeEmail(c); err != nil || rec.Code != 202 {
		t.Fatalf("ChangeEmail: err=%v status=%d body=%s", err, rec.Code, rec.Body)
	}
	if got := mailer.sent[len(mailer.sent)-1].To; got != next {
		t.Fatalf("code sent to %q, want the new address %q", got, next)
	}
	var stored string
	svc.DB.QueryRow(`SELECT email FROM users WHERE id=$1`, userID).Scan(&stored)
	if stored != old {
		t.Fatalf("email changed before the code was entered: %q", stored)
	}

	code := mailer.lastCode(t)
	c, rec, _ = signedInContext(t, svc, userID, http.MethodPost, `{"code":"`+code+`"}`, 0)
	if err := svc.ConfirmEmailChange(c); err != nil || rec.Code != 200 {
		t.Fatalf("ConfirmEmailChange: err=%v status=%d body=%s", err, rec.Code, rec.Body)
	}
	svc.DB.QueryRow(`SELECT email FROM users WHERE id=$1`, userID).Scan(&stored)
	if stored != next {
		t.Fatalf("email = %q, want %q", stored, next)
	}
	if got := mailer.sent[len(mailer.sent)-1]; got.To != old || !strings.Contains(got.Text, next) {
		t.Fatalf("no notice to the old address: %+v", got)
	}
}

func TestChangeEmail_WithoutMailChangesRightAway(t *testing.T) {
	db := testDB(t)
	svc := testService(db)
	userID := testPasswordUser(t, db, uniqueEmail(t))
	setPassword(t, db, userID, "the-password")
	next := uniqueEmail(t)

	c, rec, _ := signedInContext(t, svc, userID, http.MethodPost, changeEmailBody(next, "the-password"), 0)
	if err := svc.ChangeEmail(c); err != nil || rec.Code != 200 {
		t.Fatalf("ChangeEmail: err=%v status=%d body=%s", err, rec.Code, rec.Body)
	}
	var stored string
	db.QueryRow(`SELECT email FROM users WHERE id=$1`, userID).Scan(&stored)
	if stored != next {
		t.Fatalf("email = %q, want %q", stored, next)
	}
}

func TestChangeEmail_Refusals(t *testing.T) {
	db := testDB(t)
	svc := testService(db)
	userID := testPasswordUser(t, db, uniqueEmail(t))
	setPassword(t, db, userID, "the-password")
	taken := uniqueEmail(t)
	testPasswordUser(t, db, taken)
	oauthOnly := testPasswordUser(t, db, uniqueEmail(t))
	db.Exec(`UPDATE users SET password_hash=NULL WHERE id=$1`, oauthOnly)

	cases := []struct {
		name   string
		user   uuid.UUID
		body   string
		age    time.Duration
		status int
	}{
		{"wrong password", userID, changeEmailBody(uniqueEmail(t), "nope"), 0, 403},
		{"taken", userID, changeEmailBody(taken, "the-password"), 0, 409},
		{"invalid", userID, changeEmailBody("not an email", "the-password"), 0, 400},
		{"no password, stale sign-in", oauthOnly, changeEmailBody(uniqueEmail(t), ""), time.Hour, 403},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			c, rec, _ := signedInContext(t, svc, tc.user, http.MethodPost, tc.body, tc.age)
			if err := svc.ChangeEmail(c); err != nil || rec.Code != tc.status {
				t.Fatalf("status %d, want %d (body %s)", rec.Code, tc.status, rec.Body)
			}
		})
	}
}
