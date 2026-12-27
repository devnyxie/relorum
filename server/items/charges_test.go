package items_test

import (
	"database/sql"
	"testing"
	"time"

	"github.com/devnyxie/relorum/items"
	"github.com/google/uuid"
)

// bankFixture is a throwaway user's bank account plus helpers to give it
// merchants, bills and charges. Everything cascades away with the user,
// except merchants, removed on cleanup.
type bankFixture struct {
	t         *testing.T
	db        *sql.DB
	userID    uuid.UUID
	connID    uuid.UUID
	accountID uuid.UUID
	today     time.Time
}

func newBankFixture(t *testing.T) *bankFixture {
	t.Helper()
	db := testDB(t)
	f := &bankFixture{t: t, db: db, userID: testUser(t, db), today: time.Now().UTC().Truncate(24 * time.Hour)}
	f.connID = uuid.New()
	if _, err := db.Exec(
		`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, created_at) VALUES ($1,$2,'Test Bank','PL','sess',now())`,
		f.connID, f.userID,
	); err != nil {
		t.Fatalf("creating bank connection: %v", err)
	}
	f.accountID = f.account("PLN")
	return f
}

// account adds another account to the fixture's bank.
func (f *bankFixture) account(currency string) uuid.UUID {
	f.t.Helper()
	id := uuid.New()
	if _, err := f.db.Exec(
		`INSERT INTO accounts (kind, color, id, connection_id, user_id, account_uid, currency, created_at) VALUES ('bank', 'blue', $1,$2,$3,$4,$5,now())`,
		id, f.connID, f.userID, "acct-"+id.String(), currency,
	); err != nil {
		f.t.Fatalf("creating bank account: %v", err)
	}
	return id
}

func (f *bankFixture) merchant(name string) uuid.UUID {
	f.t.Helper()
	id := uuid.New()
	// A place, not a catalog pattern, so it never counts as catalog drift.
	if _, err := f.db.Exec(
		`INSERT INTO merchants (id, fsq_place_id, clean_name, default_category) VALUES ($1,$2,$3,'Groceries')`,
		id, "test-"+id.String(), name,
	); err != nil {
		f.t.Fatalf("creating merchant: %v", err)
	}
	f.t.Cleanup(func() {
		// Rules on it must go first (a test may still hold one), then it.
		f.db.Exec(`DELETE FROM item_rules WHERE merchant_id=$1`, id)
		f.db.Exec(`UPDATE payment_series SET merchant_id=NULL WHERE merchant_id=$1`, id)
		f.db.Exec(`DELETE FROM merchants WHERE id=$1`, id)
	})
	return id
}

// series creates an amount band with one charge per daysAgo, returning the
// series and its transactions (in the order given).
func (f *bankFixture) series(merchantID uuid.NullUUID, amount float64, avgInterval *float64, daysAgo ...int) (uuid.UUID, []uuid.UUID) {
	f.t.Helper()
	return f.seriesOn(f.accountID, "PLN", merchantID, amount, avgInterval, daysAgo...)
}

func (f *bankFixture) seriesOn(accountID uuid.UUID, currency string, merchantID uuid.NullUUID, amount float64, avgInterval *float64, daysAgo ...int) (uuid.UUID, []uuid.UUID) {
	f.t.Helper()
	seriesID := uuid.New()
	if _, err := f.db.Exec(
		`INSERT INTO payment_series (id, user_id, fingerprint, direction, currency, amount_mean, occurrence_count, first_seen, last_seen, avg_interval_days, status, merchant_id, account_id)
		 VALUES ($1,$2,$3,'DBIT',$9,$4,$5,current_date,current_date,$6,'open',$7,$8)`,
		seriesID, f.userID, "TEST "+seriesID.String(), amount, len(daysAgo), avgInterval, merchantID, accountID, currency,
	); err != nil {
		f.t.Fatalf("creating series: %v", err)
	}
	var txIDs []uuid.UUID
	for _, d := range daysAgo {
		txID := uuid.New()
		if _, err := f.db.Exec(
			`INSERT INTO transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, series_id, created_at)
			 VALUES ($1,$2,$3,$4,$5,$7,'DBIT','Test Shop',$6,now())`,
			txID, accountID, "ext-"+txID.String(), f.today.AddDate(0, 0, -d), amount, seriesID, currency,
		); err != nil {
			f.t.Fatalf("creating transaction: %v", err)
		}
		txIDs = append(txIDs, txID)
	}
	return seriesID, txIDs
}

func (f *bankFixture) item(itemType string, source items.BankSource) *items.Item {
	f.t.Helper()
	tx, err := f.db.Begin()
	if err != nil {
		f.t.Fatalf("begin: %v", err)
	}
	defer tx.Rollback()
	id, err := items.CreateFromBank(tx, f.userID, itemType, "Test item", sql.NullString{}, items.Schedule{IntervalDays: 30, MinDays: 25, MaxDays: 35}, "auto", source, f.today)
	if err != nil {
		f.t.Fatalf("CreateFromBank: %v", err)
	}
	if err := tx.Commit(); err != nil {
		f.t.Fatalf("commit: %v", err)
	}
	return f.load(id)
}

func (f *bankFixture) load(id uuid.UUID) *items.Item {
	f.t.Helper()
	item, err := items.LoadSingleItem(f.db, f.today, f.userID, id)
	if err != nil {
		f.t.Fatalf("LoadSingleItem: %v", err)
	}
	return item
}

func charges(item *items.Item) int {
	n := 0
	for _, e := range item.History {
		if e.FromBank {
			n++
		}
	}
	return n
}

func valid(id uuid.UUID) uuid.NullUUID { return uuid.NullUUID{UUID: id, Valid: true} }

// Following a bill brings its charges in as history and moves the schedule:
// last charge as last paid, the bill's rhythm, its latest price.
func TestBillRule_BringsChargesAndSchedule(t *testing.T) {
	f := newBankFixture(t)
	interval := 30.0
	seriesID, _ := f.series(uuid.NullUUID{}, 55, &interval, 62, 31, 1)

	item := f.item("subscription", items.BankSource{SeriesID: valid(seriesID)})

	if charges(item) != 3 {
		t.Fatalf("got %d charges, want 3", charges(item))
	}
	if item.AvgIntervalDays != 30 {
		t.Errorf("interval = %d, want the bill's 30", item.AvgIntervalDays)
	}
	if want := f.today.AddDate(0, 0, -1).Format("2006-01-02"); item.LastLogged == nil || *item.LastLogged != want {
		t.Errorf("lastLogged = %v, want the latest charge %s", item.LastLogged, want)
	}
	if item.Price == nil || *item.Price != 55 {
		t.Errorf("price = %v, want 55", item.Price)
	}
	if len(item.Rules) != 1 || item.Rules[0].AmountMin == nil {
		t.Errorf("rules = %+v, want the bill's payee at its amount", item.Rules)
	}
	if !item.ShowInPlanning {
		t.Error("a bill should show on planning views")
	}
}

// A whole-shop item takes every band's charges, costs its real recent
// spend, and stays off the calendar by default.
func TestShopRule_FollowsEveryBand(t *testing.T) {
	f := newBankFixture(t)
	shop := f.merchant("Test Biedronka")
	f.series(valid(shop), 43.69, nil, 40, 10)
	f.series(valid(shop), 110.83, nil, 20)

	item := f.item("consumable", items.BankSource{MerchantID: valid(shop)})

	if charges(item) != 3 {
		t.Fatalf("got %d charges, want 3", charges(item))
	}
	want := (43.69*2 + 110.83) / 3
	if item.MonthlySpend == nil || *item.MonthlySpend < want-0.01 || *item.MonthlySpend > want+0.01 {
		t.Errorf("monthlySpend = %v, want %.2f", item.MonthlySpend, want)
	}
	if item.ShowInPlanning {
		t.Error("a whole-shop item should stay off planning views under auto")
	}
}

// When a shop has a bill another item follows, the bill keeps its charges.
func TestBillRuleBeatsShopRule(t *testing.T) {
	f := newBankFixture(t)
	shop := f.merchant("Test Apple")
	interval := 30.0
	bill, _ := f.series(valid(shop), 9.99, &interval, 60, 30, 0)
	f.series(valid(shop), 34.50, nil, 12)

	icloud := f.item("subscription", items.BankSource{SeriesID: valid(bill)})
	apple := f.item("consumable", items.BankSource{MerchantID: valid(shop)})

	if charges(f.load(icloud.ID)) != 3 || charges(apple) != 1 {
		t.Errorf("bill item has %d charges, shop item %d; want 3 and 1", charges(f.load(icloud.ID)), charges(apple))
	}
}

// A charge picked by hand moves off the shop item for good: the shop's rule
// only ever claims charges nobody owns.
func TestAssignCharges_HandPickedBeatsRule(t *testing.T) {
	f := newBankFixture(t)
	shop := f.merchant("Test Castorama")
	_, txIDs := f.series(valid(shop), 89, nil, 5, 3)
	whole := f.item("consumable", items.BankSource{MerchantID: valid(shop)})

	diy := f.item("durable", items.BankSource{TransactionIDs: []uuid.UUID{txIDs[0]}})
	if err := items.ApplyRules(f.db, f.userID); err != nil {
		t.Fatalf("ApplyRules: %v", err)
	}

	if got := charges(f.load(diy.ID)); got != 1 {
		t.Errorf("DIY has %d charges, want 1", got)
	}
	if got := charges(f.load(whole.ID)); got != 1 {
		t.Errorf("shop item has %d charges, want the 1 left", got)
	}
}

// Taking a charge off a rule-fed item keeps it off after the next sync.
func TestRemoveCharge_RuleDoesNotPutItBack(t *testing.T) {
	f := newBankFixture(t)
	shop := f.merchant("Test Rossmann")
	f.series(valid(shop), 25, nil, 9, 4)
	item := f.item("consumable", items.BankSource{MerchantID: valid(shop)})

	var eventID uuid.UUID
	for _, e := range item.History {
		if e.FromBank {
			eventID = e.ID
			break
		}
	}
	if err := items.RemoveCharge(f.db, f.userID, item.ID, eventID); err != nil {
		t.Fatalf("RemoveCharge: %v", err)
	}
	if err := items.ApplyRules(f.db, f.userID); err != nil {
		t.Fatalf("ApplyRules: %v", err)
	}
	if got := charges(f.load(item.ID)); got != 1 {
		t.Errorf("got %d charges after a sync, want 1 (the removed one stays out)", got)
	}
}

// A payment already in the history (logged by hand, or a charge whose
// transaction a bank disconnect deleted) becomes the charge when it
// arrives, instead of a second entry for the same payment.
func TestBillRule_LinksExistingEntryInsteadOfDuplicating(t *testing.T) {
	f := newBankFixture(t)
	interval := 30.0
	bill, _ := f.series(uuid.NullUUID{}, 89.99, &interval, 31, 1)
	price := 89.99
	id, err := items.CadenceCreate(f.db, f.userID, "subscription", "Claude", "PLN", sql.NullString{}, &price, 30, f.today.AddDate(0, 0, -31), "auto")
	if err != nil {
		t.Fatalf("CadenceCreate: %v", err)
	}
	if err := items.AddRule(f.db, f.userID, id, items.BankSource{SeriesID: valid(bill)}, f.today); err != nil {
		t.Fatalf("AddRule: %v", err)
	}
	item := f.load(id)
	if len(item.History) != 2 || charges(item) != 2 {
		t.Errorf("history has %d entries, %d from the bank; want 2 and 2", len(item.History), charges(item))
	}
}

// A second item can't follow the same bill.
func TestBillRule_OneItemPerBill(t *testing.T) {
	f := newBankFixture(t)
	interval := 30.0
	bill, _ := f.series(uuid.NullUUID{}, 55, &interval, 30, 0)
	f.item("subscription", items.BankSource{SeriesID: valid(bill)})

	tx, err := f.db.Begin()
	if err != nil {
		t.Fatalf("begin: %v", err)
	}
	defer tx.Rollback()
	_, err = items.CreateFromBank(tx, f.userID, "subscription", "Again", sql.NullString{}, items.Schedule{IntervalDays: 30}, "auto", items.BankSource{SeriesID: valid(bill)}, f.today)
	if err != items.ErrRuleTaken {
		t.Errorf("err = %v, want ErrRuleTaken", err)
	}
}

// Renaming an item that follows a bill sends no price (it comes from the
// charges); the edit must go through and keep the bill's price.
func TestRenameBankFedItem_KeepsChargePrice(t *testing.T) {
	f := newBankFixture(t)
	interval := 30.0
	seriesID, _ := f.series(uuid.NullUUID{}, 55, &interval, 31, 1)
	item := f.item("obligation", items.BankSource{SeriesID: valid(seriesID)})

	if err := items.CadenceUpdate(f.db, f.userID, item.ID, "Water bill", sql.NullString{}, nil, items.CadenceSchedule{}, "auto"); err != nil {
		t.Fatalf("CadenceUpdate: %v", err)
	}
	got := f.load(item.ID)
	if got.Name != "Water bill" {
		t.Errorf("name = %q, want %q", got.Name, "Water bill")
	}
	if got.Price == nil || *got.Price != 55 {
		t.Errorf("price = %v, want the bill's 55 kept", got.Price)
	}

	manualID, err := items.CadenceCreate(f.db, f.userID, "subscription", "Manual", "PLN", sql.NullString{}, nil, 30, f.today, "auto")
	if err != nil {
		t.Fatalf("CadenceCreate: %v", err)
	}
	if err := items.CadenceUpdate(f.db, f.userID, manualID, "Manual", sql.NullString{}, nil, items.CadenceSchedule{}, "auto"); err != items.ErrPriceRequired {
		t.Errorf("manual item without price: err = %v, want ErrPriceRequired", err)
	}
}

// A manual item can be re-priced in another currency; one that follows a
// bill keeps the bill's.
func TestSetCurrency_ManualOnly(t *testing.T) {
	f := newBankFixture(t)
	price := 40.0
	manualID, err := items.CadenceCreate(f.db, f.userID, "subscription", "Manual", "PLN", sql.NullString{}, &price, 30, f.today, "auto")
	if err != nil {
		t.Fatalf("CadenceCreate: %v", err)
	}
	if err := items.SetCurrency(f.db, f.userID, manualID, "EUR"); err != nil {
		t.Fatalf("SetCurrency manual: %v", err)
	}
	if got := f.load(manualID); got.Currency != "EUR" {
		t.Errorf("currency = %q, want EUR", got.Currency)
	}

	interval := 30.0
	seriesID, _ := f.series(uuid.NullUUID{}, 55, &interval, 31, 1)
	followed := f.item("obligation", items.BankSource{SeriesID: valid(seriesID)})
	if err := items.SetCurrency(f.db, f.userID, followed.ID, "EUR"); err != items.ErrCurrencyFromBank {
		t.Errorf("followed item: err = %v, want ErrCurrencyFromBank", err)
	}
}
