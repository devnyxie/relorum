package wishes

// Exercises the wishlist handlers against the test Postgres (testdb).

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/internal/testdb"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type fixture struct {
	t      *testing.T
	db     *sql.DB
	svc    *Service
	userID uuid.UUID
	txID   uuid.UUID
}

// newFixture is a user with a bank account and one card payment on it.
func newFixture(t *testing.T) *fixture {
	t.Helper()
	db := testdb.Open(t)
	f := &fixture{t: t, db: db, svc: NewService(db, fx.NewService(db)), userID: uuid.New(), txID: uuid.New()}
	connID, accountID := uuid.New(), uuid.New()
	for _, q := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users (id, email, first_name, last_name, primary_currency) VALUES ($1,$2,'Wish','Test','PLN')`,
			[]any{f.userID, "wishes-" + f.userID.String() + "@example.invalid"}},
		{`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, created_at) VALUES ($1,$2,'Test Bank','PL','sess',now())`,
			[]any{connID, f.userID}},
		{`INSERT INTO accounts (kind, color, id, connection_id, user_id, account_uid, currency, created_at) VALUES ('bank','blue',$1,$2,$3,$4,'PLN',now())`,
			[]any{accountID, connID, f.userID, "acct-" + accountID.String()}},
		{`INSERT INTO transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, category, created_at)
		  VALUES ($1,$2,$3,$4,1499,'PLN','DBIT','Electro Shop','Shopping',now())`,
			[]any{f.txID, accountID, "ext-" + f.txID.String(), time.Now().AddDate(0, 0, -2).Format(time.DateOnly)}},
	} {
		if _, err := db.Exec(q.sql, q.args...); err != nil {
			t.Fatalf("fixture: %v", err)
		}
	}
	t.Cleanup(func() { db.Exec(`DELETE FROM users WHERE id=$1`, f.userID) })
	return f
}

// call runs handler as the fixture's user and decodes a wish from its answer.
func (f *fixture) call(handler func(*echo.Context) error, method, wishID, body string, wantCode int) wishResponse {
	f.t.Helper()
	req := httptest.NewRequest(method, "/", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	c := echo.New().NewContext(req, rec)
	if wishID != "" {
		c.SetPathValues(echo.PathValues{{Name: "id", Value: wishID}})
	}
	c.Set("userID", f.userID)
	if err := handler(c); err != nil {
		f.t.Fatalf("handler: %v", err)
	}
	if rec.Code != wantCode {
		f.t.Fatalf("status %d, want %d: %s", rec.Code, wantCode, rec.Body.String())
	}
	var w wishResponse
	if wantCode == http.StatusOK {
		if err := json.Unmarshal(rec.Body.Bytes(), &w); err != nil {
			f.t.Fatalf("decoding: %v", err)
		}
	}
	return w
}

func (f *fixture) create(body string) wishResponse {
	f.t.Helper()
	return f.call(f.svc.CreateWish, http.MethodPost, "", body, http.StatusOK)
}

func (f *fixture) setAside(accountID uuid.UUID) float64 {
	f.t.Helper()
	var amount sql.NullFloat64
	if err := f.db.QueryRow(`SELECT amount FROM account_set_aside WHERE account_id=$1`, accountID).Scan(&amount); err != nil && err != sql.ErrNoRows {
		f.t.Fatal(err)
	}
	return amount.Float64
}

func TestCreateNormalizesAndPrices(t *testing.T) {
	f := newFixture(t)
	w := f.create(`{"name":"  Headphones ","url":"shop.example/x","notes":" black ","currency":"PLN","price":1299}`)
	if w.Name != "Headphones" || w.Priority != "normal" || w.Notes == nil || *w.Notes != "black" {
		t.Fatalf("got %+v", w)
	}
	if w.URL == nil || *w.URL != "https://shop.example/x" {
		t.Fatalf("url = %v, want https added", w.URL)
	}
	if len(w.Prices) != 1 || w.Prices[0].Amount != "1299.00" || w.PrimaryRate == nil || *w.PrimaryRate != 1 || w.Progress != "0.00" {
		t.Fatalf("prices %+v rate %v progress %s", w.Prices, w.PrimaryRate, w.Progress)
	}

	f.call(f.svc.CreateWish, http.MethodPost, "", `{"name":" ","currency":"PLN"}`, http.StatusBadRequest)
	f.call(f.svc.CreateWish, http.MethodPost, "", `{"name":"x"}`, http.StatusBadRequest)
	f.call(f.svc.CreateWish, http.MethodPost, "", `{"name":"x","currency":"PLN","url":"javascript://alert(1)"}`, http.StatusBadRequest)
	f.call(f.svc.CreateWish, http.MethodPost, "", `{"name":"x","currency":"PLN","priority":"urgent"}`, http.StatusBadRequest)
	f.call(f.svc.CreateWish, http.MethodPost, "", `{"name":"x","currency":"PLN","targetDate":"2099-01-01"}`, http.StatusBadRequest)
	f.call(f.svc.CreateWish, http.MethodPost, "", `{"name":"x","currency":"PLN","notes":"`+strings.Repeat("a", 1001)+`"}`, http.StatusBadRequest)
}

func TestPriceLogAndCurrency(t *testing.T) {
	f := newFixture(t)
	w := f.create(`{"name":"Lamp","currency":"PLN","price":200}`)
	w = f.call(f.svc.SetPrice, http.MethodPost, w.ID.String(), `{"amount":180}`, http.StatusOK)
	if len(w.Prices) != 1 || w.Prices[0].Amount != "180.00" {
		t.Fatalf("prices %+v, want one corrected row", w.Prices)
	}
	if _, err := f.db.Exec(`UPDATE wish_prices SET recorded_on = recorded_on - 30 WHERE wish_id=$1`, w.ID); err != nil {
		t.Fatal(err)
	}
	w = f.call(f.svc.SetPrice, http.MethodPost, w.ID.String(), `{"amount":150}`, http.StatusOK)
	if len(w.Prices) != 2 || w.Prices[1].Amount != "150.00" {
		t.Fatalf("prices %+v, want the old one kept", w.Prices)
	}

	// A new currency restates the whole log at today's rate (4.27 PLN/EUR).
	w = f.call(f.svc.UpdateWish, http.MethodPatch, w.ID.String(), `{"name":"Lamp","currency":"EUR"}`, http.StatusOK)
	if w.Currency != "EUR" || w.Prices[1].Amount != "35.13" || w.PrimaryRate == nil || *w.PrimaryRate < 4 {
		t.Fatalf("after EUR: %+v rate %v", w.Prices, w.PrimaryRate)
	}
}

// Saving is the goal ledger: contributions are progress, and buying or
// letting go stops them counting as set aside.
func TestSavingThenBuying(t *testing.T) {
	f := newFixture(t)
	cash := f.account(t, "PLN", 2000)
	w := f.create(`{"name":"Phone","iconKey":"brand:apple","currency":"PLN","price":1499}`)
	w = f.call(f.svc.Contribute, http.MethodPost, w.ID.String(), `{"accountId":"`+cash.String()+`","amount":600}`, http.StatusOK)
	if w.Progress != "600.00" || len(w.Holdings) != 1 || len(w.Contributions) != 1 {
		t.Fatalf("after deposit %+v", w)
	}
	if got := f.setAside(cash); got != 600 {
		t.Fatalf("set aside %v, want 600", got)
	}

	w = f.call(f.svc.Decide, http.MethodPost, w.ID.String(), `{"kind":"bought","transactionId":"`+f.txID.String()+`"}`, http.StatusOK)
	if w.Outcome == nil || w.Outcome.Purchase == nil || w.Outcome.Purchase.Name != "Electro Shop" {
		t.Fatalf("outcome %+v", w.Outcome)
	}
	if w.Outcome.DecidedOn != w.Outcome.Purchase.Date {
		t.Fatalf("decided %s, want the purchase's day %s", w.Outcome.DecidedOn, w.Outcome.Purchase.Date)
	}
	if got := f.setAside(cash); got != 0 {
		t.Fatalf("bought wish still sets aside %v", got)
	}
	f.call(f.svc.Decide, http.MethodPost, w.ID.String(), `{"kind":"dropped"}`, http.StatusConflict)

	// Right after, Undo takes it back as if it never happened.
	w = f.call(f.svc.UndoDecision, http.MethodPost, w.ID.String(), ``, http.StatusOK)
	if w.Outcome != nil || w.Progress != "600.00" || f.setAside(cash) != 600 {
		t.Fatalf("undo should restore the money: %+v", w)
	}
}

// Back on the wishlist later is a fresh start: the money was spent or
// freed, so nothing is held again and auto-save stays off.
func TestReopenStartsWanted(t *testing.T) {
	f := newFixture(t)
	cash := f.account(t, "PLN", 2000)
	w := f.create(`{"name":"Phone","currency":"PLN","price":1499}`)
	id := w.ID.String()
	f.call(f.svc.Contribute, http.MethodPost, id, `{"accountId":"`+cash.String()+`","amount":600}`, http.StatusOK)
	f.autoSave(w.ID, cash)
	f.call(f.svc.Decide, http.MethodPost, id, `{"kind":"dropped"}`, http.StatusOK)

	// Older than the undo window: Undo refuses.
	if _, err := f.db.Exec(`UPDATE wish_outcomes SET recorded_at = now() - interval '1 hour' WHERE wish_id=$1`, w.ID); err != nil {
		t.Fatal(err)
	}
	f.call(f.svc.UndoDecision, http.MethodPost, id, ``, http.StatusConflict)

	w = f.call(f.svc.Reopen, http.MethodDelete, id, ``, http.StatusOK)
	if w.Outcome != nil || w.Progress != "0.00" || len(w.Holdings) != 0 || f.setAside(cash) != 0 {
		t.Fatalf("reopened wish holds money: %+v", w)
	}
	if w.Schedule == nil || w.Schedule.Active {
		t.Fatalf("auto-save should be paused, kept: %+v", w.Schedule)
	}
	if n := len(w.Contributions); n != 2 || w.Contributions[1].Source != "adjustment" || w.Contributions[1].Amount != "-600.00" {
		t.Fatalf("ledger should keep the deposit and its release: %+v", w.Contributions)
	}
}

// autoSave turns on a monthly auto-save that already saved this month, so
// it never fires during a test.
func (f *fixture) autoSave(wishID, accountID uuid.UUID) {
	f.t.Helper()
	if _, err := f.db.Exec(
		`INSERT INTO wish_schedules (wish_id, account_id, amount, mode, day_of_month, active, last_fired_month)
		 VALUES ($1, $2, 100, 'fixed', 1, true, date_trunc('month', now())::date)`, wishID, accountID,
	); err != nil {
		f.t.Fatal(err)
	}
}

func TestStopSaving(t *testing.T) {
	f := newFixture(t)
	cash := f.account(t, "PLN", 2000)
	card := f.account(t, "PLN", 1000)
	w := f.create(`{"name":"Bike","currency":"PLN","price":900}`)
	id := w.ID.String()
	f.call(f.svc.Contribute, http.MethodPost, id, `{"accountId":"`+cash.String()+`","amount":300}`, http.StatusOK)
	f.call(f.svc.Contribute, http.MethodPost, id, `{"accountId":"`+card.String()+`","amount":50}`, http.StatusOK)
	f.autoSave(w.ID, cash)

	w = f.call(f.svc.StopSaving, http.MethodDelete, id, ``, http.StatusOK)
	if w.Progress != "0.00" || len(w.Holdings) != 0 || f.setAside(cash) != 0 || f.setAside(card) != 0 {
		t.Fatalf("stopped wish still holds money: %+v", w)
	}
	if w.Schedule == nil || w.Schedule.Active {
		t.Fatalf("auto-save should be paused: %+v", w.Schedule)
	}

	f.call(f.svc.Decide, http.MethodPost, id, `{"kind":"bought"}`, http.StatusOK)
	f.call(f.svc.StopSaving, http.MethodDelete, id, ``, http.StatusConflict)
}

func TestPaceNeedsPriceAndDate(t *testing.T) {
	f := newFixture(t)
	w := f.create(`{"name":"Bike","currency":"PLN"}`)
	date := time.Now().AddDate(0, 6, 0).Format(time.DateOnly)
	f.call(f.svc.UpdateWish, http.MethodPatch, w.ID.String(), `{"name":"Bike","targetDate":"`+date+`"}`, http.StatusBadRequest)
	f.call(f.svc.SetPrice, http.MethodPost, w.ID.String(), `{"amount":3000}`, http.StatusOK)
	w = f.call(f.svc.UpdateWish, http.MethodPatch, w.ID.String(), `{"name":"Bike","targetDate":"`+date+`"}`, http.StatusOK)
	if w.SuggestedMonthlyPace == nil {
		t.Fatal("no pace with a price and a date")
	}
}

func TestPurchaseMustBeTheUsers(t *testing.T) {
	f := newFixture(t)
	other := newFixture(t)
	w := f.create(`{"name":"Desk","currency":"PLN"}`)
	f.call(f.svc.Decide, http.MethodPost, w.ID.String(), `{"kind":"bought","transactionId":"`+other.txID.String()+`"}`, http.StatusNotFound)
	f.call(f.svc.Decide, http.MethodPost, w.ID.String(), `{"kind":"maybe"}`, http.StatusBadRequest)
	// Another user's wish is invisible.
	other.call(other.svc.Decide, http.MethodPost, w.ID.String(), `{"kind":"dropped"}`, http.StatusNotFound)
	other.call(other.svc.UpdateWish, http.MethodPatch, w.ID.String(), `{"name":"Mine"}`, http.StatusNotFound)
}

func TestTrackFromPurchase(t *testing.T) {
	f := newFixture(t)
	w := f.create(`{"name":"Vacuum","iconKey":"lucide:fan","currency":"PLN"}`)
	f.call(f.svc.Track, http.MethodPost, w.ID.String(), `{"lifespanDays":1825}`, http.StatusBadRequest)
	f.call(f.svc.Decide, http.MethodPost, w.ID.String(), `{"kind":"bought","transactionId":"`+f.txID.String()+`"}`, http.StatusOK)
	f.call(f.svc.Track, http.MethodPost, w.ID.String(), `{"lifespanDays":5}`, http.StatusBadRequest)
	w = f.call(f.svc.Track, http.MethodPost, w.ID.String(), `{"lifespanDays":1825}`, http.StatusOK)
	if w.Outcome.ItemID == nil {
		t.Fatal("no item linked")
	}
	var typ, icon string
	var minDays, maxDays int
	var charged bool
	if err := f.db.QueryRow(
		`SELECT i.type, i.icon_key, p.interval_min_days, p.interval_max_days,
		        EXISTS(SELECT 1 FROM item_events e WHERE e.item_id = i.id AND e.transaction_id = $2)
		 FROM tracked_items i JOIN item_stock_profiles p ON p.item_id = i.id WHERE i.id = $1`,
		*w.Outcome.ItemID, f.txID,
	).Scan(&typ, &icon, &minDays, &maxDays, &charged); err != nil {
		t.Fatal(err)
	}
	if typ != "durable" || icon != "lucide:fan" || minDays >= 1825 || maxDays <= 1825 || !charged {
		t.Fatalf("item %s %s %d-%d charged=%v", typ, icon, minDays, maxDays, charged)
	}
	f.call(f.svc.Track, http.MethodPost, w.ID.String(), `{"lifespanDays":1825}`, http.StatusConflict)
}

func TestTrackWithoutPurchaseUsesPrice(t *testing.T) {
	f := newFixture(t)
	w := f.create(`{"name":"Chair","currency":"EUR","price":450}`)
	f.call(f.svc.Decide, http.MethodPost, w.ID.String(), `{"kind":"bought"}`, http.StatusOK)
	w = f.call(f.svc.Track, http.MethodPost, w.ID.String(), `{"lifespanDays":3650}`, http.StatusOK)
	var price float64
	var currency string
	if err := f.db.QueryRow(`SELECT price, currency FROM tracked_items WHERE id=$1`, *w.Outcome.ItemID).Scan(&price, &currency); err != nil {
		t.Fatal(err)
	}
	if price != 450 || currency != "EUR" {
		t.Fatalf("item priced %v %s", price, currency)
	}
}

func TestDroppedCantCarryPurchase(t *testing.T) {
	f := newFixture(t)
	w := f.create(`{"name":"Gadget","currency":"PLN"}`)
	w = f.call(f.svc.Decide, http.MethodPost, w.ID.String(), `{"kind":"dropped","transactionId":"`+f.txID.String()+`"}`, http.StatusOK)
	if w.Outcome.Kind != "dropped" || w.Outcome.Purchase != nil {
		t.Fatalf("outcome %+v", w.Outcome)
	}
}
