package bank

import (
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestStoreSession_ReconnectMovesAccountAndKeepsHistory(t *testing.T) {
	db := testDB(t)
	s := &Service{DB: db}
	userID := testUser(t, db)

	first := &Session{SessionID: "sess-1", Accounts: []SessionAccount{
		{UID: uuid.NewString(), AccountID: "PL001", Name: "Main", Currency: "PLN", IdentificationHash: "hash-" + userID.String()},
	}}
	if _, err := s.storeSession(userID, "Test Bank", "PL", first, nil); err != nil {
		t.Fatalf("first storeSession: %v", err)
	}
	var accountID, firstConn uuid.UUID
	if err := db.QueryRow(`SELECT id, connection_id FROM bank_accounts WHERE user_id=$1`, userID).Scan(&accountID, &firstConn); err != nil {
		t.Fatalf("loading account: %v", err)
	}
	if _, err := db.Exec(
		`INSERT INTO bank_transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, created_at)
		 VALUES ($1,$2,'ext-1',$3,10.00,'PLN','DBIT','Shop',now())`,
		uuid.New(), accountID, time.Now().UTC().Format("2006-01-02"),
	); err != nil {
		t.Fatalf("inserting transaction: %v", err)
	}
	if _, err := db.Exec(`UPDATE bank_accounts SET last_synced_at=now() WHERE id=$1`, accountID); err != nil {
		t.Fatal(err)
	}

	// Renewal: a new session, a new uid, the same account.
	renewed := &Session{SessionID: "sess-2", Accounts: []SessionAccount{
		{UID: uuid.NewString(), AccountID: "PL001", Name: "Main", Currency: "PLN", IdentificationHash: "hash-" + userID.String()},
	}}
	if _, err := s.storeSession(userID, "Test Bank", "PL", renewed, nil); err != nil {
		t.Fatalf("renewal storeSession: %v", err)
	}

	var accounts, connections, transactions int
	var sameID bool
	var lastSynced *time.Time
	if err := db.QueryRow(`SELECT count(*), bool_and(id=$2), max(last_synced_at) FROM bank_accounts WHERE user_id=$1`, userID, accountID).
		Scan(&accounts, &sameID, &lastSynced); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(`SELECT count(*) FROM bank_connections WHERE user_id=$1`, userID).Scan(&connections); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(`SELECT count(*) FROM bank_transactions WHERE account_id=$1`, accountID).Scan(&transactions); err != nil {
		t.Fatal(err)
	}
	if accounts != 1 || !sameID {
		t.Fatalf("want the one original account kept, got %d accounts (same id: %v)", accounts, sameID)
	}
	if connections != 1 {
		t.Fatalf("want the replaced connection removed, got %d connections", connections)
	}
	if transactions != 1 {
		t.Fatalf("want the account's history kept, got %d transactions", transactions)
	}
	if lastSynced != nil {
		t.Fatalf("want last_synced_at reset so the new session syncs, got %v", lastSynced)
	}
}

func TestStoreSession_SecondBankAddsAlongside(t *testing.T) {
	db := testDB(t)
	s := &Service{DB: db}
	userID := testUser(t, db)

	for i, bank := range []string{"Bank A", "Bank B"} {
		sess := &Session{SessionID: uuid.NewString(), Accounts: []SessionAccount{
			{UID: uuid.NewString(), Name: bank, Currency: "PLN", IdentificationHash: bank + userID.String()},
		}}
		if _, err := s.storeSession(userID, bank, "PL", sess, nil); err != nil {
			t.Fatalf("storeSession %d: %v", i, err)
		}
	}
	var connections, accounts int
	if err := db.QueryRow(`SELECT count(*) FROM bank_connections WHERE user_id=$1`, userID).Scan(&connections); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(`SELECT count(*) FROM bank_accounts WHERE user_id=$1`, userID).Scan(&accounts); err != nil {
		t.Fatal(err)
	}
	if connections != 2 || accounts != 2 {
		t.Fatalf("want 2 connections and 2 accounts, got %d and %d", connections, accounts)
	}
}
