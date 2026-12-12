package user

// This exercises resolveOAuthUser directly against a real Postgres (same
// convention as server/items/items_test.go: connect to the dev DB from
// server/.env, skip cleanly if it isn't reachable) rather than mocking
// Google/GitHub's APIs - the security-sensitive part of the OAuth flow is
// entirely in how a verified provider identity maps to a user row, which
// has nothing to do with HTTP.

import (
	"database/sql"
	"errors"
	"fmt"
	"github.com/devnyxie/relorum/instance"
	"github.com/devnyxie/relorum/internal/testdb"
	"testing"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/oauth"
	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib"
)

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	db := testdb.Open(t)
	return db
}

func testPasswordUser(t *testing.T, db *sql.DB, email string) uuid.UUID {
	t.Helper()
	id, err := createUser(db, "Test", "User", email, sql.NullString{String: "x", Valid: true}, true, testInvite(t, db))
	if err != nil {
		t.Fatalf("createUser: %v", err)
	}
	t.Cleanup(func() {
		if _, err := db.Exec(`DELETE FROM users WHERE id=$1`, id); err != nil {
			t.Errorf("cleaning up test user: %v", err)
		}
	})
	return id
}

// testInvite makes sure the test instance has an owner and returns a fresh
// invite to it.
func testInvite(t *testing.T, db *sql.DB) string {
	t.Helper()
	var owner uuid.UUID
	err := db.QueryRow(`SELECT id FROM users WHERE role = 'owner'`).Scan(&owner)
	if errors.Is(err, sql.ErrNoRows) {
		owner = uuid.New()
		_, err = db.Exec(`INSERT INTO users (id, email, first_name, last_name, role, created_at) VALUES ($1, $2, 'Test', 'Owner', 'owner', now())`,
			owner, "owner-"+owner.String()+"@example.com")
	}
	if err != nil {
		t.Fatalf("test owner: %v", err)
	}
	token, _, err := instance.CreateInvite(db, owner, "test", 1)
	if err != nil {
		t.Fatalf("CreateInvite: %v", err)
	}
	return token
}

func uniqueEmail(t *testing.T) string {
	t.Helper()
	id, err := uuid.NewRandom()
	if err != nil {
		t.Fatalf("uuid.NewRandom: %v", err)
	}
	return fmt.Sprintf("oauth-test-%s@example.com", id.String())
}

func TestResolveOAuthUser_SignInWithNoExistingAccount_ReturnsNoAccount(t *testing.T) {
	db := testDB(t)
	oauthSvc := oauth.NewService(db)
	email := uniqueEmail(t)

	userID, outcome, err := resolveOAuthUser(db, oauthSvc, auth.NewService(db), "github", "gh-"+email, email, "Test", "User", "signin", "", Region{})
	if err != nil {
		t.Fatalf("resolveOAuthUser: %v", err)
	}
	if outcome != oauthNoAccount {
		t.Fatalf("expected oauthNoAccount, got %v", outcome)
	}
	if userID != (uuid.UUID{}) {
		t.Fatalf("expected zero user id, got %v", userID)
	}

	var count int
	if err := db.QueryRow("SELECT count(*) FROM users WHERE email=$1", email).Scan(&count); err != nil {
		t.Fatalf("count users: %v", err)
	}
	if count != 0 {
		t.Fatalf("expected no account to be created from a sign-in attempt with no match, got %d", count)
	}
}

func TestResolveOAuthUser_SignUpWithWrongInviteCode_ReturnsInviteRequired(t *testing.T) {
	db := testDB(t)
	oauthSvc := oauth.NewService(db)
	email := uniqueEmail(t)

	_, outcome, err := resolveOAuthUser(db, oauthSvc, auth.NewService(db), "github", "gh-"+email, email, "Test", "User", "signup", "not-an-invite", Region{})
	if err != nil {
		t.Fatalf("resolveOAuthUser: %v", err)
	}
	if outcome != oauthInviteRequired {
		t.Fatalf("expected oauthInviteRequired, got %v", outcome)
	}
}

func TestResolveOAuthUser_SignUpWithValidInvite_CreatesAndLinksAccount(t *testing.T) {
	db := testDB(t)
	oauthSvc := oauth.NewService(db)
	email := uniqueEmail(t)
	subject := "gh-" + email

	userID, outcome, err := resolveOAuthUser(db, oauthSvc, auth.NewService(db), "github", subject, email, "Ada", "Lovelace", "signup", testInvite(t, db), Region{})
	if err != nil {
		t.Fatalf("resolveOAuthUser: %v", err)
	}
	t.Cleanup(func() {
		if _, err := db.Exec(`DELETE FROM users WHERE id=$1`, userID); err != nil {
			t.Errorf("cleaning up test user: %v", err)
		}
	})
	if outcome != oauthResolved {
		t.Fatalf("expected oauthResolved, got %v", outcome)
	}

	linkedID, linked, err := oauthSvc.FindLinkedUser("github", subject)
	if err != nil {
		t.Fatalf("FindLinkedUser: %v", err)
	}
	if !linked || linkedID != userID {
		t.Fatalf("expected the github identity to be linked to the newly created user")
	}
}

func TestResolveOAuthUser_SignUp_StartsInTheBrowsersRegion(t *testing.T) {
	db := testDB(t)
	email := uniqueEmail(t)

	region := Region{Currency: "PLN", Timezone: "Europe/Warsaw", Country: "XX"}
	userID, _, err := resolveOAuthUser(db, oauth.NewService(db), auth.NewService(db), "github", "gh-"+email, email, "Ada", "Lovelace", "signup", testInvite(t, db), region)
	if err != nil {
		t.Fatalf("resolveOAuthUser: %v", err)
	}
	t.Cleanup(func() { db.Exec(`DELETE FROM users WHERE id=$1`, userID) })

	var currency, timezone, country string
	if err := db.QueryRow(`SELECT primary_currency, timezone, country FROM users WHERE id=$1`, userID).Scan(&currency, &timezone, &country); err != nil {
		t.Fatal(err)
	}
	// An unsupported country keeps the column default instead of failing.
	if currency != "PLN" || timezone != "Europe/Warsaw" || country == "XX" {
		t.Errorf("got %s / %s / %s", currency, timezone, country)
	}
}

// TestResolveOAuthUser_MatchingVerifiedEmail_LinksExistingPasswordAccount
// is the case the whole account-linking design exists for: someone who
// signed up with a password, then hits "Continue with GitHub" using the
// same, GitHub-verified email - they must land back in the same account,
// not a second one.
func TestResolveOAuthUser_MatchingVerifiedEmail_LinksExistingPasswordAccount(t *testing.T) {
	db := testDB(t)
	oauthSvc := oauth.NewService(db)
	email := uniqueEmail(t)
	existingID := testPasswordUser(t, db, email)
	subject := "gh-" + email

	userID, outcome, err := resolveOAuthUser(db, oauthSvc, auth.NewService(db), "github", subject, email, "Test", "User", "signin", "", Region{})
	if err != nil {
		t.Fatalf("resolveOAuthUser: %v", err)
	}
	if outcome != oauthResolved {
		t.Fatalf("expected oauthResolved, got %v", outcome)
	}
	if userID != existingID {
		t.Fatalf("expected the GitHub identity to link to the existing password account %v, got %v", existingID, userID)
	}

	var count int
	if err := db.QueryRow("SELECT count(*) FROM users WHERE email=$1", email).Scan(&count); err != nil {
		t.Fatalf("count users: %v", err)
	}
	if count != 1 {
		t.Fatalf("expected linking to reuse the existing account rather than create a second one, got %d users", count)
	}
}

func TestResolveOAuthUser_AlreadyLinkedIdentity_ReturnsSameUserWithoutRelinking(t *testing.T) {
	db := testDB(t)
	oauthSvc := oauth.NewService(db)
	email := uniqueEmail(t)
	existingID := testPasswordUser(t, db, email)
	subject := "gh-" + email

	if err := oauthSvc.LinkAccount(existingID, "github", subject); err != nil {
		t.Fatalf("LinkAccount: %v", err)
	}

	userID, outcome, err := resolveOAuthUser(db, oauthSvc, auth.NewService(db), "github", subject, email, "Test", "User", "signin", "", Region{})
	if err != nil {
		t.Fatalf("resolveOAuthUser: %v", err)
	}
	if outcome != oauthResolved || userID != existingID {
		t.Fatalf("expected the already-linked identity to resolve straight to %v, got %v (outcome %v)", existingID, userID, outcome)
	}
}

// TestResolveOAuthUser_DifferentProviderSameEmail_LinksSameAccount covers
// oauth_accounts' documented multi-provider case: Google and GitHub both
// ending up linked to one account because they share a verified email.
func TestResolveOAuthUser_DifferentProviderSameEmail_LinksSameAccount(t *testing.T) {
	db := testDB(t)
	oauthSvc := oauth.NewService(db)
	email := uniqueEmail(t)
	existingID := testPasswordUser(t, db, email)

	googleID, _, err := resolveOAuthUser(db, oauthSvc, auth.NewService(db), "google", "g-"+email, email, "Test", "User", "signin", "", Region{})
	if err != nil {
		t.Fatalf("resolveOAuthUser (google): %v", err)
	}
	githubID, _, err := resolveOAuthUser(db, oauthSvc, auth.NewService(db), "github", "gh-"+email, email, "Test", "User", "signin", "", Region{})
	if err != nil {
		t.Fatalf("resolveOAuthUser (github): %v", err)
	}

	if googleID != existingID || githubID != existingID {
		t.Fatalf("expected both providers to link to the existing account %v, got google=%v github=%v", existingID, googleID, githubID)
	}
}
