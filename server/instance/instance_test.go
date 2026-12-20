package instance

import (
	"database/sql"
	"errors"
	"testing"

	"github.com/devnyxie/relorum/internal/testdb"
	"github.com/google/uuid"
)

func newAccount(t *testing.T, db *sql.DB, invite string) (uuid.UUID, Role, error) {
	t.Helper()
	tx, err := db.Begin()
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	id := uuid.New()
	if _, err := tx.Exec(`INSERT INTO users (id, email, first_name, last_name, created_at) VALUES ($1, $2, 'T', 'T', now())`,
		id, "join-"+id.String()+"@example.invalid"); err != nil {
		t.Fatal(err)
	}
	role, err := Join(tx, id, invite)
	if err != nil {
		return id, role, err
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Exec(`DELETE FROM users WHERE id = $1`, id) })
	return id, role, nil
}

func TestJoin(t *testing.T) {
	db := testdb.Open(t)
	var owner uuid.UUID
	if err := db.QueryRow(`SELECT id FROM users WHERE role = 'owner'`).Scan(&owner); errors.Is(err, sql.ErrNoRows) {
		var role Role
		owner, role, err = newAccount(t, db, "")
		if err != nil || role != Owner {
			t.Fatalf("first account = %v, %v; want the owner", role, err)
		}
	} else if err != nil {
		t.Fatal(err)
	}

	if _, _, err := newAccount(t, db, ""); !errors.Is(err, ErrInviteRequired) {
		t.Errorf("without an invite = %v, want ErrInviteRequired", err)
	}
	if _, _, err := newAccount(t, db, "made-up"); !errors.Is(err, ErrInviteRequired) {
		t.Errorf("with a made-up invite = %v, want ErrInviteRequired", err)
	}

	token, invite, err := CreateInvite(db, owner, "", 1)
	if err != nil {
		t.Fatal(err)
	}
	if _, role, err := newAccount(t, db, token); err != nil || role != Member {
		t.Errorf("with an invite = %v, %v; want a member", role, err)
	}
	if _, _, err := newAccount(t, db, token); !errors.Is(err, ErrInviteRequired) {
		t.Errorf("reusing an invite = %v, want ErrInviteRequired", err)
	}

	revoked, _, err := CreateInvite(db, owner, "", 1)
	if err != nil {
		t.Fatal(err)
	}
	db.Exec(`UPDATE invites SET revoked_at = now() WHERE token_hash = $1`, hashToken(revoked))
	if _, _, err := newAccount(t, db, revoked); !errors.Is(err, ErrInviteRequired) {
		t.Errorf("a revoked invite = %v, want ErrInviteRequired", err)
	}

	expired, _, err := CreateInvite(db, owner, "", 1)
	if err != nil {
		t.Fatal(err)
	}
	db.Exec(`UPDATE invites SET created_at = now() - interval '3 days', expires_at = now() - interval '1 day' WHERE token_hash = $1`, hashToken(expired))
	if _, _, err := newAccount(t, db, expired); !errors.Is(err, ErrInviteRequired) {
		t.Errorf("an expired invite = %v, want ErrInviteRequired", err)
	}
	db.Exec(`DELETE FROM invites WHERE id = $1 OR token_hash IN ($2, $3)`, invite.ID, hashToken(revoked), hashToken(expired))
}

func TestAdminRoles(t *testing.T) {
	db := testdb.Open(t)
	svc := &Service{DB: db}
	var owner uuid.UUID
	if err := db.QueryRow(`SELECT id FROM users WHERE role = 'owner'`).Scan(&owner); errors.Is(err, sql.ErrNoRows) {
		if owner, _, err = newAccount(t, db, ""); err != nil {
			t.Fatal(err)
		}
	} else if err != nil {
		t.Fatal(err)
	}
	join := func() uuid.UUID {
		t.Helper()
		token, _, err := CreateInvite(db, owner, "", 1)
		if err != nil {
			t.Fatal(err)
		}
		id, _, err := newAccount(t, db, token)
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	admin, other, member := join(), join(), join()

	if err := svc.SetRole(admin, Admin); err != nil {
		t.Fatal(err)
	}
	if err := svc.SetRole(other, Admin); err != nil {
		t.Fatal(err)
	}
	if role, _ := svc.RoleOf(admin); !role.ManagesInstance() {
		t.Errorf("admin's role = %q", role)
	}
	if err := svc.SetRole(owner, Member); !errors.Is(err, ErrOwnerRole) {
		t.Errorf("demoting the owner = %v", err)
	}
	if err := svc.SetRole(member, "owner"); !errors.Is(err, ErrUnknownRole) {
		t.Errorf("making an owner = %v", err)
	}

	for name, c := range map[string]struct {
		actor, target uuid.UUID
		want          error
	}{
		"admin removes a member":  {admin, member, nil},
		"admin removes an admin":  {admin, other, ErrRemoveAdmin},
		"admin removes the owner": {admin, owner, ErrRemoveOwner},
		"owner removes an admin":  {owner, other, nil},
		"removing yourself":       {admin, admin, ErrNoSuchMember},
		"nobody":                  {owner, uuid.New(), ErrNoSuchMember},
	} {
		if err := svc.RemovableMember(c.actor, c.target); !errors.Is(err, c.want) {
			t.Errorf("%s = %v, want %v", name, err, c.want)
		}
	}
}
