package user

import (
	"database/sql"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
)

func userCurrency(t *testing.T, db *sql.DB, userID uuid.UUID) string {
	t.Helper()
	var c string
	if err := db.QueryRow(`SELECT currency FROM users WHERE id=$1`, userID).Scan(&c); err != nil {
		t.Fatalf("reading user currency: %v", err)
	}
	return c
}

func setUserCurrency(t *testing.T, db *sql.DB, userID uuid.UUID, currency string) {
	t.Helper()
	if _, err := db.Exec(`UPDATE users SET currency=$1 WHERE id=$2`, currency, userID); err != nil {
		t.Fatalf("setting user currency: %v", err)
	}
}

// Cascades from the user's own cleanup, so no t.Cleanup of its own.
func addBankAccount(t *testing.T, db *sql.DB, userID uuid.UUID, currency string) {
	t.Helper()
	connID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, created_at) VALUES ($1,$2,'Test Bank','PL',$3,$4)`,
		connID, userID, uuid.NewString(), time.Now().UTC(),
	); err != nil {
		t.Fatalf("inserting connection: %v", err)
	}
	if _, err := db.Exec(
		`INSERT INTO bank_accounts (id, connection_id, user_id, account_uid, currency, created_at) VALUES ($1,$2,$3,$4,$5,$6)`,
		uuid.New(), connID, userID, uuid.NewString(), currency, time.Now().UTC(),
	); err != nil {
		t.Fatalf("inserting account: %v", err)
	}
}

func TestAlignCurrencyWithBank_BankCurrencyOverridesAnExplicitChoice(t *testing.T) {
	db := testDB(t)
	userID := testPasswordUser(t, db, uniqueEmail(t))
	setUserCurrency(t, db, userID, "USD")
	addBankAccount(t, db, userID, "PLN")

	if err := AlignCurrencyWithBank(db, userID); err != nil {
		t.Fatalf("AlignCurrencyWithBank: %v", err)
	}
	if got := userCurrency(t, db, userID); got != "PLN" {
		t.Errorf("currency = %q, want PLN", got)
	}
}

func TestAlignCurrencyWithBank_LeavesUserChoiceWhenBankIsNotUnambiguous(t *testing.T) {
	db := testDB(t)

	noBank := testPasswordUser(t, db, uniqueEmail(t))
	setUserCurrency(t, db, noBank, "USD")

	mixed := testPasswordUser(t, db, uniqueEmail(t))
	setUserCurrency(t, db, mixed, "USD")
	addBankAccount(t, db, mixed, "PLN")
	addBankAccount(t, db, mixed, "EUR")

	unsupported := testPasswordUser(t, db, uniqueEmail(t))
	setUserCurrency(t, db, unsupported, "USD")
	addBankAccount(t, db, unsupported, "XXX")

	for name, id := range map[string]uuid.UUID{"no bank": noBank, "mixed": mixed, "unsupported": unsupported} {
		if err := AlignCurrencyWithBank(db, id); err != nil {
			t.Fatalf("%s: AlignCurrencyWithBank: %v", name, err)
		}
		if got := userCurrency(t, db, id); got != "USD" {
			t.Errorf("%s: currency = %q, want USD untouched", name, got)
		}
	}
}

func TestSetCurrency_RejectsAChangeAwayFromTheBankCurrency(t *testing.T) {
	db := testDB(t)
	svc := &Service{DB: db}
	userID := testPasswordUser(t, db, uniqueEmail(t))
	addBankAccount(t, db, userID, "PLN")
	setUserCurrency(t, db, userID, "PLN")

	if err := svc.setCurrency(userID, "USD"); !errors.Is(err, errCurrencyLockedByBank) {
		t.Fatalf("setCurrency(USD) error = %v, want errCurrencyLockedByBank", err)
	}
	if got := userCurrency(t, db, userID); got != "PLN" {
		t.Errorf("currency = %q, want PLN unchanged", got)
	}
	if err := svc.setCurrency(userID, "PLN"); err != nil {
		t.Errorf("setCurrency(PLN) = %v, want nil (matches the bank)", err)
	}
}

func TestSetCurrency_FreeChoiceWithoutABank(t *testing.T) {
	db := testDB(t)
	svc := &Service{DB: db}
	userID := testPasswordUser(t, db, uniqueEmail(t))

	if err := svc.setCurrency(userID, "EUR"); err != nil {
		t.Fatalf("setCurrency: %v", err)
	}
	if got := userCurrency(t, db, userID); got != "EUR" {
		t.Errorf("currency = %q, want EUR", got)
	}
}

func TestCurrencies_ListIsConsistentAndOffersRUBAndEUR(t *testing.T) {
	seen := map[string]bool{}
	for _, c := range Currencies {
		if len(c.Code) != 3 || c.Name == "" || seen[c.Code] {
			t.Errorf("bad or duplicate currency entry %+v", c)
		}
		seen[c.Code] = true
		if !AllowedCurrencies[c.Code] {
			t.Errorf("%s listed but not allowed", c.Code)
		}
	}
	for _, code := range []string{"RUB", "EUR", "PLN", "USD"} {
		if !AllowedCurrencies[code] {
			t.Errorf("%s must be selectable", code)
		}
	}
	if len(AllowedCurrencies) != len(Currencies) {
		t.Errorf("AllowedCurrencies has %d codes, list has %d", len(AllowedCurrencies), len(Currencies))
	}
}

func TestValidTimezone(t *testing.T) {
	for name, want := range map[string]bool{"Europe/Moscow": true, "UTC": true, "": false, "Local": false, "Mars/Base": false} {
		if got := validTimezone(name); got != want {
			t.Errorf("validTimezone(%q) = %v, want %v", name, got, want)
		}
	}
}
