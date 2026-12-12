package user

import (
	"database/sql"
	"testing"
	"time"

	"github.com/devnyxie/relorum/fx"
	"github.com/google/uuid"
)

func userCurrency(t *testing.T, db *sql.DB, userID uuid.UUID) string {
	t.Helper()
	var c string
	if err := db.QueryRow(`SELECT primary_currency FROM users WHERE id=$1`, userID).Scan(&c); err != nil {
		t.Fatalf("reading user currency: %v", err)
	}
	return c
}

func setUserCurrency(t *testing.T, db *sql.DB, userID uuid.UUID, currency string) {
	t.Helper()
	if _, err := db.Exec(`UPDATE users SET primary_currency=$1 WHERE id=$2`, currency, userID); err != nil {
		t.Fatalf("setting user currency: %v", err)
	}
}

// One connection with an account per currency. Cascades from the user's
// own cleanup, so no t.Cleanup of its own.
func addBankConnection(t *testing.T, db *sql.DB, userID uuid.UUID, currencies ...string) uuid.UUID {
	t.Helper()
	connID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, created_at) VALUES ($1,$2,'Test Bank','PL',$3,$4)`,
		connID, userID, uuid.NewString(), time.Now().UTC(),
	); err != nil {
		t.Fatalf("inserting connection: %v", err)
	}
	for _, currency := range currencies {
		if _, err := db.Exec(
			`INSERT INTO accounts (kind, color, id, connection_id, user_id, account_uid, currency, created_at) VALUES ('bank', 'blue', $1,$2,$3,$4,$5,$6)`,
			uuid.New(), connID, userID, uuid.NewString(), currency, time.Now().UTC(),
		); err != nil {
			t.Fatalf("inserting account: %v", err)
		}
	}
	return connID
}

func TestAdoptFirstBankCurrency_FirstBankSetsTheCurrency(t *testing.T) {
	db := testDB(t)
	userID := testPasswordUser(t, db, uniqueEmail(t))
	setUserCurrency(t, db, userID, "USD")
	connID := addBankConnection(t, db, userID, "PLN")

	if err := AdoptFirstBankCurrency(db, userID, connID); err != nil {
		t.Fatalf("AdoptFirstBankCurrency: %v", err)
	}
	if got := userCurrency(t, db, userID); got != "PLN" {
		t.Errorf("currency = %q, want PLN", got)
	}
}

func TestAdoptFirstBankCurrency_LeavesTheChoiceOtherwise(t *testing.T) {
	db := testDB(t)

	mixed := testPasswordUser(t, db, uniqueEmail(t))
	mixedConn := addBankConnection(t, db, mixed, "PLN", "EUR")

	unsupported := testPasswordUser(t, db, uniqueEmail(t))
	unsupportedConn := addBankConnection(t, db, unsupported, "VND")

	later := testPasswordUser(t, db, uniqueEmail(t))
	addBankConnection(t, db, later, "EUR")
	laterConn := addBankConnection(t, db, later, "PLN")

	for name, c := range map[string][2]uuid.UUID{
		"mixed": {mixed, mixedConn}, "unsupported": {unsupported, unsupportedConn}, "second bank": {later, laterConn},
	} {
		setUserCurrency(t, db, c[0], "USD")
		if err := AdoptFirstBankCurrency(db, c[0], c[1]); err != nil {
			t.Fatalf("%s: AdoptFirstBankCurrency: %v", name, err)
		}
		if got := userCurrency(t, db, c[0]); got != "USD" {
			t.Errorf("%s: currency = %q, want USD untouched", name, got)
		}
	}
}

func TestSetCurrency_FreeWithABankAndKeepsTheCushion(t *testing.T) {
	db := testDB(t)
	userID := testPasswordUser(t, db, uniqueEmail(t))
	addBankConnection(t, db, userID, "PLN")
	setUserCurrency(t, db, userID, "PLN")
	if _, err := db.Exec(`INSERT INTO flexible_cushions (user_id, amount, currency) VALUES ($1, 400, 'PLN')`, userID); err != nil {
		t.Fatal(err)
	}

	if err := setCurrency(db, userID, "EUR"); err != nil {
		t.Fatalf("setCurrency(EUR): %v", err)
	}
	if got := userCurrency(t, db, userID); got != "EUR" {
		t.Errorf("currency = %q, want EUR", got)
	}
	var amount float64
	var currency string
	if err := db.QueryRow(`SELECT amount, currency FROM flexible_cushions WHERE user_id=$1`, userID).Scan(&amount, &currency); err != nil {
		t.Fatal(err)
	}
	if amount != 400 || currency != "PLN" {
		t.Errorf("cushion = %v %s, want 400 PLN as set", amount, currency)
	}
}

func TestSetCurrency_FreeChoiceWithoutABank(t *testing.T) {
	db := testDB(t)
	userID := testPasswordUser(t, db, uniqueEmail(t))

	if err := setCurrency(db, userID, "EUR"); err != nil {
		t.Fatalf("setCurrency: %v", err)
	}
	if got := userCurrency(t, db, userID); got != "EUR" {
		t.Errorf("currency = %q, want EUR", got)
	}
}

func TestSelectableCurrencies_OfferTheExpectedCurrencies(t *testing.T) {
	db := testDB(t)
	for code, want := range map[string]bool{"RUB": true, "EUR": true, "PLN": true, "USD": true, "VND": false, "XXX": false} {
		got, err := fx.Selectable(db, code)
		if err != nil {
			t.Fatal(err)
		}
		if got != want {
			t.Errorf("fx.Selectable(%s) = %v, want %v", code, got, want)
		}
	}
}

func TestValidTimezone(t *testing.T) {
	for name, want := range map[string]bool{"Europe/Moscow": true, "UTC": true, "": false, "Local": false, "Mars/Base": false} {
		if got := validTimezone(name); got != want {
			t.Errorf("validTimezone(%q) = %v, want %v", name, got, want)
		}
	}
}
