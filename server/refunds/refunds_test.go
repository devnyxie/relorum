package refunds

import (
	"database/sql"
	"errors"
	"testing"
	"time"

	"github.com/devnyxie/relorum/internal/testdb"
	"github.com/google/uuid"
)

type fixture struct {
	t             *testing.T
	db            *sql.DB
	svc           *Service
	user, account uuid.UUID
}

func setup(t *testing.T) fixture {
	t.Helper()
	db := testdb.Open(t)
	f := fixture{t: t, db: db, svc: NewService(db), user: uuid.New(), account: uuid.New()}
	conn := uuid.New()
	f.exec(`INSERT INTO users (id, email, first_name, last_name, primary_currency) VALUES ($1,$2,'Refunds','Test','PLN')`,
		f.user, "refunds-test-"+f.user.String()+"@example.invalid")
	t.Cleanup(func() { db.Exec(`DELETE FROM users WHERE id=$1`, f.user) })
	f.exec(`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, created_at)
		VALUES ($1,$2,'Test Bank','PL',$3,now())`, conn, f.user, uuid.NewString())
	f.exec(`INSERT INTO accounts (kind, color, id, connection_id, user_id, account_uid, currency, created_at)
		VALUES ('bank','blue',$1,$2,$3,$4,'PLN',now())`, f.account, conn, f.user, uuid.NewString())
	return f
}

func (f fixture) exec(query string, args ...any) {
	f.t.Helper()
	if _, err := f.db.Exec(query, args...); err != nil {
		f.t.Fatal(err)
	}
}

func (f fixture) add(day int, direction string, amount float64, payee, description string) uuid.UUID {
	f.t.Helper()
	id := uuid.New()
	f.exec(`INSERT INTO transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, category,
		counterparty_name, clean_merchant_name, description, created_at)
		VALUES ($1,$2,$3,$4,$5,'PLN',$6,'Shopping',$7,$7,$8,now())`,
		id, f.account, uuid.NewString(), time.Date(2026, 10, day, 0, 0, 0, 0, time.UTC), amount, direction, payee, description)
	return id
}

func (f fixture) of(id uuid.UUID) Refunds {
	f.t.Helper()
	out, err := f.svc.Of(f.user, id)
	if err != nil {
		f.t.Fatal(err)
	}
	return out
}

func (f fixture) link(a, b uuid.UUID) {
	f.t.Helper()
	if err := f.svc.Link(f.user, a, b); err != nil {
		f.t.Fatal(err)
	}
}

func TestLink_CoversWhatBothHaveLeft(t *testing.T) {
	f := setup(t)
	shoes, shirt := f.add(1, "DBIT", 100, "Shoes", ""), f.add(2, "DBIT", 80, "Shirt", "")
	back := f.add(5, "CRDT", 150, "Anna", "")
	f.link(shoes, back)
	f.link(back, shirt)

	if got := f.of(shoes).Left; got != "0.00" {
		t.Errorf("shoes left = %s", got)
	}
	if got := f.of(shirt).Left; got != "30.00" {
		t.Errorf("shirt left = %s", got)
	}
	if got := f.of(back); got.Left != "0.00" || len(got.Links) != 2 {
		t.Errorf("credit = %+v", got)
	}
	if err := f.svc.Link(f.user, shirt, back); !errors.Is(err, ErrNothingLeft) {
		t.Errorf("linking a spent credit: %v", err)
	}
	if err := f.svc.Unlink(f.user, shoes, back); err != nil {
		t.Fatal(err)
	}
	if got := f.of(shoes); got.Left != "100.00" || len(got.Links) != 0 {
		t.Errorf("after unlink = %+v", got)
	}
}

func TestLink_Refuses(t *testing.T) {
	f, other := setup(t), setup(t)
	a, b := f.add(1, "DBIT", 10, "A", ""), f.add(1, "DBIT", 10, "B", "")
	theirs := other.add(1, "CRDT", 10, "A", "")
	if err := f.svc.Link(f.user, a, b); !errors.Is(err, ErrDirection) {
		t.Errorf("two purchases: %v", err)
	}
	if err := f.svc.Link(f.user, a, theirs); !errors.Is(err, ErrNotFound) {
		t.Errorf("someone else's payment: %v", err)
	}
	euros := f.add(2, "CRDT", 10, "A", "")
	f.exec(`UPDATE transactions SET currency='EUR' WHERE id=$1`, euros)
	if err := f.svc.Link(f.user, a, euros); !errors.Is(err, ErrCurrency) {
		t.Errorf("two currencies: %v", err)
	}
	mine := f.add(2, "CRDT", 10, "A", "")
	f.link(a, mine)
	if err := other.svc.Unlink(other.user, a, mine); !errors.Is(err, ErrNotFound) {
		t.Errorf("unlinking someone else's: %v", err)
	}
	if _, err := other.svc.Of(other.user, a); !errors.Is(err, ErrNotFound) {
		t.Errorf("reading someone else's: %v", err)
	}
}

func TestLinkReferenced(t *testing.T) {
	f := setup(t)
	all := uuid.NullUUID{UUID: f.user, Valid: true}
	bought := f.add(1, "DBIT", 72.48, "PayPro", "Zakup BLIK PayPro ref:111 OBCIĄŻENIE")
	f.add(1, "DBIT", 62.48, "PayPro", "Zakup BLIK PayPro ref:1112 OBCIĄŻENIE")
	back := f.add(9, "CRDT", 62.48, "PayPro", "Zwrot BLIK PayPro ref:222 do transakcji ref:111 UZNANIE")
	if err := f.svc.LinkReferenced(all); err != nil {
		t.Fatal(err)
	}
	if got := f.of(bought); got.Left != "10.00" || len(got.Links) != 1 || got.Links[0].ID != back {
		t.Fatalf("referenced purchase = %+v", got)
	}
	// Taken apart by the user, it stays apart.
	if err := f.svc.Unlink(f.user, bought, back); err != nil {
		t.Fatal(err)
	}
	if err := f.svc.LinkReferenced(all); err != nil {
		t.Fatal(err)
	}
	if got := f.of(bought); len(got.Links) != 0 {
		t.Fatalf("relinked = %+v", got)
	}
	if got := f.of(bought).Suggestion; got == nil || got.ID != back {
		t.Fatalf("suggestion = %+v", got)
	}
}

func TestSuggestion(t *testing.T) {
	f := setup(t)
	// The refund's amount equals an unrelated purchase's; the shop decides.
	shop := f.add(1, "DBIT", 122.85, "X-KOM", "")
	f.add(18, "DBIT", 49.99, "Half Price", "")
	partial := f.add(20, "CRDT", 49.99, "", "ZWROT PŁATNOŚCI KARTĄ 49.99 PLN X-KOM SP. Z O. O.")
	if got := f.of(partial).Suggestion; got == nil || got.ID != shop {
		t.Errorf("shop refund: %+v", got)
	}
	covered := f.add(28, "DBIT", 1147, "Klarna", "")
	cover := f.add(27, "CRDT", 1147, "", "WPŁATA NA KARTE")
	if got := f.of(covered).Suggestion; got == nil || got.ID != cover {
		t.Errorf("same amount: %+v", got)
	}
	lone := f.add(28, "DBIT", 300, "Lidl", "")
	if got := f.of(lone).Suggestion; got != nil {
		t.Errorf("nothing fits, got %+v", got)
	}
	found, err := f.svc.Candidates(f.user, lone, "wpłata")
	if err != nil || len(found) != 1 || found[0].ID != cover {
		t.Errorf("search = %+v, %v", found, err)
	}
}

func TestDropStale(t *testing.T) {
	f := setup(t)
	bought, back := f.add(1, "DBIT", 50, "A", ""), f.add(2, "CRDT", 50, "A", "")
	f.link(bought, back)
	f.exec(`UPDATE transactions SET amount = 60 WHERE id = $1`, bought)
	if err := DropStale(f.db, bought); err != nil {
		t.Fatal(err)
	}
	if got := f.of(bought); len(got.Links) != 1 || got.Left != "10.00" {
		t.Fatalf("still fits = %+v", got)
	}
	f.exec(`UPDATE transactions SET amount = 40 WHERE id = $1`, bought)
	if err := DropStale(f.db, bought); err != nil {
		t.Fatal(err)
	}
	if got := f.of(bought); len(got.Links) != 0 {
		t.Fatalf("too small now = %+v", got)
	}
}
