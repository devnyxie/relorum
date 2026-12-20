package bank

import (
	"testing"
	"time"

	"github.com/google/uuid"
)

// Disconnecting forgets the bank data but not the account: a reconnect
// (here without an identification hash, matched by IBAN) lands back on it,
// followed bill intact.
func TestDisconnect_KeepsTheAccountForAReconnect(t *testing.T) {
	db := testDB(t)
	s := &Service{DB: db}
	userID := testUser(t, db)
	session := func(id string) *Session {
		return &Session{SessionID: id, Accounts: []SessionAccount{
			{UID: uuid.NewString(), AccountID: "PL-KEEP-" + userID.String(), Name: "Main", Currency: "PLN"},
		}}
	}

	connID, err := s.storeSession(userID, "Test Bank", "PL", session("sess-a"))
	if err != nil {
		t.Fatalf("storeSession: %v", err)
	}
	var accountID uuid.UUID
	if err := db.QueryRow(`SELECT id FROM accounts WHERE user_id=$1`, userID).Scan(&accountID); err != nil {
		t.Fatal(err)
	}
	followed, loose, itemID := uuid.New(), uuid.New(), uuid.New()
	for _, id := range []uuid.UUID{followed, loose} {
		if _, err := db.Exec(
			`INSERT INTO payment_series (id, user_id, account_id, fingerprint, direction, currency, amount_mean, first_seen, last_seen, status)
			 VALUES ($1,$2,$3,$4,'DBIT','PLN',10,current_date,current_date,'open')`,
			id, userID, accountID, "TEST "+id.String(),
		); err != nil {
			t.Fatal(err)
		}
		if _, err := db.Exec(
			`INSERT INTO transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, series_id, created_at)
			 VALUES ($1,$2,$3,$4,10,'PLN','DBIT','Shop',$5,now())`,
			uuid.New(), accountID, "ext-"+id.String(), time.Now().UTC().Format("2006-01-02"), id,
		); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Exec(`INSERT INTO tracked_items (id, user_id, name, type, currency) VALUES ($1,$2,'Bill','obligation','PLN')`, itemID, userID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`INSERT INTO item_rules (item_id, user_id, payee_fingerprint, amount_min, amount_max) VALUES ($1,$2,$3,9,11)`, itemID, userID, "TEST "+followed.String()); err != nil {
		t.Fatal(err)
	}

	if err := s.forgetConnection(userID, connID); err != nil {
		t.Fatalf("forgetConnection: %v", err)
	}
	var transactions, series, rules int
	var detached bool
	if err := db.QueryRow(
		`SELECT (SELECT count(*) FROM transactions WHERE account_id=$1),
		        (SELECT count(*) FROM payment_series WHERE account_id=$1),
		        (SELECT count(*) FROM item_rules WHERE item_id=$2),
		        (SELECT connection_id IS NULL FROM accounts WHERE id=$1)`, accountID, itemID,
	).Scan(&transactions, &series, &rules, &detached); err != nil {
		t.Fatalf("after disconnect: %v", err)
	}
	if transactions != 0 || series != 0 || rules != 1 || !detached {
		t.Fatalf("after disconnect: %d transactions, %d series, %d rules, detached %v; want 0, 0, the followed payee, true", transactions, series, rules, detached)
	}

	if _, err := s.storeSession(userID, "Test Bank", "PL", session("sess-b")); err != nil {
		t.Fatalf("reconnect storeSession: %v", err)
	}
	var accounts int
	var sameID bool
	if err := db.QueryRow(
		`SELECT count(*), bool_and(id=$2) FROM accounts WHERE user_id=$1 AND connection_id IS NOT NULL`,
		userID, accountID,
	).Scan(&accounts, &sameID); err != nil {
		t.Fatal(err)
	}
	if accounts != 1 || !sameID {
		t.Errorf("after reconnect: %d accounts (same id %v), want the original account back", accounts, sameID)
	}
}

// Renewing consent makes a new connection; the user's name for the bank
// moves onto it rather than being lost every 90 days.
func TestRenewal_KeepsTheBankName(t *testing.T) {
	db := testDB(t)
	s := &Service{DB: db}
	userID := testUser(t, db)
	session := func(id string) *Session {
		return &Session{SessionID: id, Accounts: []SessionAccount{
			{UID: uuid.NewString(), AccountID: "PL-NAME-" + userID.String(), Name: "Main", Currency: "PLN", IdentificationHash: "hash-name-" + userID.String()},
		}}
	}
	first, err := s.storeSession(userID, "Test Bank", "PL", session("sess-1"))
	if err != nil {
		t.Fatalf("storeSession: %v", err)
	}
	if _, err := db.Exec(`UPDATE bank_connections SET custom_name='Dad''s bank' WHERE id=$1`, first); err != nil {
		t.Fatal(err)
	}
	renewed, err := s.storeSession(userID, "Test Bank", "PL", session("sess-2"))
	if err != nil {
		t.Fatalf("renewal storeSession: %v", err)
	}
	var connections int
	var name *string
	if err := db.QueryRow(`SELECT count(*), max(custom_name) FROM bank_connections WHERE user_id=$1`, userID).Scan(&connections, &name); err != nil {
		t.Fatal(err)
	}
	if connections != 1 || renewed == first || name == nil || *name != "Dad's bank" {
		t.Errorf("after renewal: %d connections, name %v; want the one renewed connection still named Dad's bank", connections, name)
	}
}
