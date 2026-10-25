package user

import (
	"context"
	"database/sql"
	"errors"
	"testing"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/mail"
	"github.com/devnyxie/relorum/oauth"
)

// captureMailer records what would have been emailed.
type captureMailer struct{ sent []mail.Message }

func (m *captureMailer) Send(_ context.Context, msg mail.Message) error {
	m.sent = append(m.sent, msg)
	return nil
}

func (m *captureMailer) lastCode(t *testing.T) string {
	t.Helper()
	if len(m.sent) == 0 {
		t.Fatal("no email sent")
	}
	subject := m.sent[len(m.sent)-1].Subject
	return subject[len(subject)-6:]
}

func mailingService(t *testing.T) (*Service, *captureMailer) {
	db := testDB(t)
	mailer := &captureMailer{}
	return &Service{DB: db, Auth: auth.NewService(db), OAuth: oauth.NewService(db), Mail: mailer}, mailer
}

func TestEmailCode_WorksOnceAndOnlyForItsPurpose(t *testing.T) {
	svc, mailer := mailingService(t)
	ctx := context.Background()
	email := uniqueEmail(t)
	userID := testPasswordUser(t, svc.DB, email)

	if err := svc.issueCode(ctx, userID, email, purposeVerifyEmail); err != nil {
		t.Fatalf("issueCode: %v", err)
	}
	code := mailer.lastCode(t)

	if err := svc.consumeCode(ctx, userID, purposeResetPassword, code); !errors.Is(err, errCodeInvalid) {
		t.Errorf("code for another purpose = %v, want errCodeInvalid", err)
	}
	if err := svc.consumeCode(ctx, userID, purposeVerifyEmail, code); err != nil {
		t.Fatalf("first use = %v, want nil", err)
	}
	if err := svc.consumeCode(ctx, userID, purposeVerifyEmail, code); !errors.Is(err, errCodeInvalid) {
		t.Errorf("second use = %v, want errCodeInvalid", err)
	}
}

func TestEmailCode_DiesAfterTooManyWrongGuesses(t *testing.T) {
	svc, mailer := mailingService(t)
	ctx := context.Background()
	email := uniqueEmail(t)
	userID := testPasswordUser(t, svc.DB, email)

	if err := svc.issueCode(ctx, userID, email, purposeResetPassword); err != nil {
		t.Fatalf("issueCode: %v", err)
	}
	code := mailer.lastCode(t)
	wrong := "000000"
	if code == wrong {
		wrong = "111111"
	}
	for range maxCodeAttempts {
		if err := svc.consumeCode(ctx, userID, purposeResetPassword, wrong); !errors.Is(err, errCodeInvalid) {
			t.Fatalf("wrong guess = %v, want errCodeInvalid", err)
		}
	}
	if err := svc.consumeCode(ctx, userID, purposeResetPassword, code); !errors.Is(err, errCodeInvalid) {
		t.Errorf("right code after the limit = %v, want errCodeInvalid", err)
	}
}

func TestEmailCode_ResendIsRateLimited(t *testing.T) {
	svc, _ := mailingService(t)
	ctx := context.Background()
	email := uniqueEmail(t)
	userID := testPasswordUser(t, svc.DB, email)

	if err := svc.issueCode(ctx, userID, email, purposeVerifyEmail); err != nil {
		t.Fatalf("issueCode: %v", err)
	}
	if err := svc.issueCode(ctx, userID, email, purposeVerifyEmail); !errors.Is(err, errCodeTooSoon) {
		t.Errorf("immediate resend = %v, want errCodeTooSoon", err)
	}
}

func TestResolveOAuthUser_ClaimsUnverifiedPasswordAccount(t *testing.T) {
	db := testDB(t)
	email := uniqueEmail(t)
	squatter := testPasswordUser(t, db, email)
	if _, err := db.Exec(`UPDATE users SET email_verified_at=NULL WHERE id=$1`, squatter); err != nil {
		t.Fatal(err)
	}
	authSvc := auth.NewService(db)
	if _, err := authSvc.CreateSession(squatter); err != nil {
		t.Fatal(err)
	}

	userID, outcome, err := resolveOAuthUser(db, oauth.NewService(db), authSvc, "github", "gh-"+email, email, "Test", "User", "signin", "", Region{})
	if err != nil || outcome != oauthResolved || userID != squatter {
		t.Fatalf("resolveOAuthUser = %v, %v, %v", userID, outcome, err)
	}
	var hash sql.NullString
	var verified bool
	var sessions int
	if err := db.QueryRow(
		`SELECT password_hash, email_verified_at IS NOT NULL, (SELECT count(*) FROM sessions WHERE user_id=$1) FROM users WHERE id=$1`, userID,
	).Scan(&hash, &verified, &sessions); err != nil {
		t.Fatal(err)
	}
	if hash.Valid || !verified || sessions != 0 {
		t.Errorf("after claim: password kept=%v verified=%v sessions=%d, want no password, verified, no sessions", hash.Valid, verified, sessions)
	}
}

func TestLinkProvider_RefusesAnotherAccountsIdentity(t *testing.T) {
	db := testDB(t)
	oauthSvc := oauth.NewService(db)
	owner := testPasswordUser(t, db, uniqueEmail(t))
	other := testPasswordUser(t, db, uniqueEmail(t))
	subject := "gh-" + uniqueEmail(t)

	if err := linkProvider(db, oauthSvc, owner, "github", subject); err != nil {
		t.Fatalf("first link = %v", err)
	}
	if err := linkProvider(db, oauthSvc, owner, "github", subject); err != nil {
		t.Errorf("relinking the same identity = %v, want nil", err)
	}
	if err := linkProvider(db, oauthSvc, other, "github", subject); !errors.Is(err, errIdentityTaken) {
		t.Errorf("linking someone else's identity = %v, want errIdentityTaken", err)
	}
	if err := linkProvider(db, oauthSvc, owner, "github", "gh-second-"+subject); !errors.Is(err, errProviderLinked) {
		t.Errorf("a second GitHub login = %v, want errProviderLinked", err)
	}
}
