package items_test

import (
	"database/sql"
	"math"
	"testing"

	"github.com/devnyxie/relorum/items"
	"github.com/google/uuid"
)

// One person's own item for a shop takes their new charges there, even
// while a household item follows the shop on every account.
func TestShopRule_OneAccountClaimsBeforeEveryAccount(t *testing.T) {
	f := newBankFixture(t)
	shop := f.merchant("Biedronka")
	dad := f.account("PLN")
	f.series(valid(shop), 40, nil, 20, 10)
	dadSeries, _ := f.seriesOn(dad, "PLN", valid(shop), 40, nil, 15, 5)

	household := f.item("consumable", items.BankSource{MerchantID: valid(shop)})
	if charges(household) != 4 {
		t.Fatalf("household has %d charges, want all 4", charges(household))
	}
	dads := f.item("consumable", items.BankSource{MerchantID: valid(shop), AccountID: valid(dad)})
	if charges(dads) != 0 {
		t.Fatalf("dad's item took %d charges another item already has", charges(dads))
	}

	if _, err := f.db.Exec(
		`INSERT INTO transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, series_id, created_at)
		 VALUES ($1,$2,$3,$4,40,'PLN','DBIT','Test Shop',$5,now())`,
		uuid.New(), dad, "ext-"+uuid.NewString(), f.today, dadSeries,
	); err != nil {
		t.Fatal(err)
	}
	if err := items.ApplyRules(f.db, f.userID); err != nil {
		t.Fatalf("ApplyRules: %v", err)
	}
	if got := charges(f.load(dads.ID)); got != 1 {
		t.Errorf("dad's item has %d charges, want the new one", got)
	}
	if got := charges(f.load(household.ID)); got != 4 {
		t.Errorf("household has %d charges, want 4 (the new one is dad's)", got)
	}
}

// An item started from an account in another currency is priced in it, and
// says how to show it in the primary currency.
func TestItemFromAnotherCurrency_IsPricedInIt(t *testing.T) {
	f := newBankFixture(t)
	eur := f.account("EUR")
	interval := 30.0
	bill, _ := f.seriesOn(eur, "EUR", uuid.NullUUID{}, 12.99, &interval, 31, 1)

	item := f.item("subscription", items.BankSource{SeriesID: valid(bill)})

	if item.Currency != "EUR" {
		t.Fatalf("currency = %s, want the account's EUR", item.Currency)
	}
	if item.Price == nil || *item.Price != 12.99 {
		t.Errorf("price = %v, want 12.99 EUR", item.Price)
	}
	var want sql.NullFloat64
	if err := f.db.QueryRow(`SELECT fx_rate('EUR', 'PLN', $1::date)`, f.today).Scan(&want); err != nil {
		t.Fatal(err)
	}
	if want.Valid && (item.PrimaryRate == nil || math.Abs(*item.PrimaryRate-want.Float64) > 1e-9) {
		t.Errorf("primaryRate = %v, want today's EUR→PLN %v", item.PrimaryRate, want.Float64)
	}
	for _, e := range item.History {
		if e.Currency != "EUR" {
			t.Errorf("charge on %s in %s, want EUR", e.Date, e.Currency)
		}
	}
}

// Binding a manual item to an account in another currency converts its
// price rather than relabelling it.
func TestAddRule_ConvertsAManualPrice(t *testing.T) {
	f := newBankFixture(t)
	shop := f.merchant("Lidl")
	eur := f.account("EUR")
	_, txIDs := f.seriesOn(eur, "EUR", valid(shop), 20, nil, 3)
	// Its one charge is another item's, so the binding brings none along.
	f.item("consumable", items.BankSource{TransactionIDs: txIDs})

	price := 100.0
	manual, err := items.CadenceCreate(f.db, f.userID, "obligation", "Groceries", "PLN", sql.NullString{}, &price, 30, f.today, "auto")
	if err != nil {
		t.Fatalf("CadenceCreate: %v", err)
	}
	if err := items.AddRule(f.db, f.userID, manual, items.BankSource{MerchantID: valid(shop), AccountID: valid(eur)}, f.today); err != nil {
		t.Fatalf("AddRule: %v", err)
	}

	var want sql.NullFloat64
	if err := f.db.QueryRow(`SELECT round(100 * fx_rate('PLN', 'EUR', $1::date), 2)`, f.today).Scan(&want); err != nil {
		t.Fatal(err)
	}
	if !want.Valid {
		t.Skip("no PLN→EUR rate for today")
	}
	item := f.load(manual)
	if item.Currency != "EUR" || item.Price == nil || *item.Price != want.Float64 {
		t.Errorf("got %v %s, want %v EUR (100 PLN converted)", item.Price, item.Currency, want.Float64)
	}
}
