package wishes

// Money set aside for wishes, against the test Postgres (testdb).

import (
	"context"
	"database/sql"
	"math"
	"net/http"
	"testing"
	"time"

	"github.com/devnyxie/relorum/balance"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/scope"
	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib"
)

// account is a manual account holding balance in currency.
func (f *fixture) account(t *testing.T, currency string, balance float64) uuid.UUID {
	t.Helper()
	id := uuid.New()
	if _, err := f.db.Exec(
		`INSERT INTO accounts (kind, color, id, user_id, name, currency, created_at) VALUES ('manual', 'blue', $1,$2,$3,$4,now())`,
		id, f.userID, "Test "+currency, currency,
	); err != nil {
		t.Fatal(err)
	}
	if _, err := f.db.Exec(`INSERT INTO account_balance_entries (account_id, recorded_on, amount) VALUES ($1, current_date, $2)`, id, balance); err != nil {
		t.Fatal(err)
	}
	return id
}

func (f *fixture) wish(t *testing.T, currency string) uuid.UUID {
	t.Helper()
	id := uuid.New()
	if _, err := f.db.Exec(`INSERT INTO wishes (id, user_id, name, currency, position) SELECT $1,$2,$3,$4, COALESCE(MAX(position), 0) + 1 FROM wishes WHERE user_id=$2`, id, f.userID, "Wish "+currency, currency); err != nil {
		t.Fatal(err)
	}
	return id
}

func (f *fixture) deposit(t *testing.T, wishID, accountID uuid.UUID, amount float64, force bool) *reserveNeedsConfirmation {
	t.Helper()
	confirm, err := f.svc.setAside(f.userID, wishID, []holdingChange{{accountID: accountID, delta: amount}}, "manual", force)
	if err != nil {
		t.Fatal(err)
	}
	return confirm
}

func near(a, b float64) bool { return math.Abs(a-b) < 0.005 }

// Money set aside on a PLN account is exactly that many złoty for "safe to
// spend", whatever the wish's currency; only money in another currency
// converts.
func TestSetAside_StaysInTheAccountsCurrency(t *testing.T) {
	f := newFixture(t)
	pln, eur := f.account(t, "PLN", 1000), f.account(t, "EUR", 500)
	trip := f.wish(t, "EUR")
	f.deposit(t, trip, pln, 300, false)
	f.deposit(t, trip, eur, 100, false)

	sc, err := scope.All(f.db, f.userID)
	if err != nil {
		t.Fatal(err)
	}
	day := time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC)
	rates := fx.NewTable(map[string]map[time.Time]float64{"PLN": {day: 4}})
	got, err := balance.SetAside(f.db, sc, rates, day)
	if err != nil {
		t.Fatal(err)
	}
	if !near(got, 300+100*4) {
		t.Errorf("set aside = %.2f PLN, want 700 (300 PLN as is + 100 EUR at 4)", got)
	}
}

// Setting aside more than an account has free asks first, naming that
// account; force goes ahead.
func TestSetAside_ConfirmsBeyondFreeMoney(t *testing.T) {
	f := newFixture(t)
	cash := f.account(t, "PLN", 100)
	wish := f.wish(t, "PLN")
	if confirm := f.deposit(t, wish, cash, 80, false); confirm != nil {
		t.Fatalf("80 of 100 free: got confirmation %+v", confirm)
	}
	confirm := f.deposit(t, wish, cash, 30, false)
	if confirm == nil || len(confirm.Accounts) != 1 || confirm.Accounts[0].AccountID != cash || confirm.Accounts[0].Free != "20.00" {
		t.Fatalf("30 with 20 free: confirmation = %+v, want the account with 20.00 free", confirm)
	}
	if confirm := f.deposit(t, wish, cash, 30, true); confirm != nil {
		t.Fatalf("forced: got confirmation %+v", confirm)
	}
	var held float64
	if err := f.db.QueryRow(`SELECT amount FROM account_set_aside WHERE account_id=$1`, cash).Scan(&held); err != nil {
		t.Fatal(err)
	}
	if !near(held, 110) {
		t.Errorf("held = %.2f, want 110", held)
	}
}

// A decided wish's money no longer counts as set aside.
func TestSetAside_DecidedWishReleases(t *testing.T) {
	f := newFixture(t)
	cash := f.account(t, "PLN", 100)
	wish := f.wish(t, "PLN")
	f.deposit(t, wish, cash, 60, false)
	if _, err := f.db.Exec(`INSERT INTO wish_outcomes (wish_id, user_id, kind, decided_on) VALUES ($1,$2,'dropped',current_date)`, wish, f.userID); err != nil {
		t.Fatal(err)
	}
	var n int
	if err := f.db.QueryRow(`SELECT count(*) FROM account_set_aside WHERE account_id=$1`, cash).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 0 {
		t.Errorf("decided wish still sets money aside")
	}
}

// Holdings are set per account; only differences become entries, and an
// account left out keeps what it holds.
func TestHoldingTargets(t *testing.T) {
	f := newFixture(t)
	a, b, c := f.account(t, "PLN", 1000), f.account(t, "PLN", 1000), f.account(t, "PLN", 1000)
	wish := f.wish(t, "PLN")
	f.deposit(t, wish, a, 100, false)
	f.deposit(t, wish, b, 50, false)

	changes, err := f.svc.holdingTargets(wish, map[uuid.UUID]float64{a: 40, b: 50, c: 25})
	if err != nil {
		t.Fatal(err)
	}
	got := map[uuid.UUID]float64{}
	for _, ch := range changes {
		got[ch.accountID] = ch.delta
	}
	if len(got) != 2 || !near(got[a], -60) || !near(got[c], 25) {
		t.Fatalf("changes = %+v, want a -60 and c +25 (b unchanged)", got)
	}
}

// An account outside the user's totals can't take wish money.
func TestSetAside_RejectsOthersAccounts(t *testing.T) {
	f := newFixture(t)
	other := newFixture(t)
	theirs := other.account(t, "PLN", 100)
	wish := f.wish(t, "PLN")
	if _, err := f.svc.setAside(f.userID, wish, []holdingChange{{accountID: theirs, delta: 10}}, "manual", true); err != errAccount {
		t.Fatalf("err = %v, want errAccount", err)
	}
}

// Auto-save works out the pace in the wish's currency and sets it aside in
// the account's.
func TestScheduleAmount_AutoConverts(t *testing.T) {
	today := time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC)
	wishID, accountID := uuid.New(), uuid.New()
	sn := &snapshot{
		today:           today,
		wishCurrency:    map[uuid.UUID]string{wishID: "EUR"},
		accountCurrency: map[uuid.UUID]string{accountID: "PLN"},
		held:            map[uuid.UUID]map[uuid.UUID]float64{wishID: {accountID: 400}},
		rates:           fx.NewTable(map[string]map[time.Time]float64{"PLN": {today: 4}}),
	}
	target := sql.NullFloat64{Float64: 1100, Valid: true}
	date := sql.NullTime{Time: today.AddDate(0, 10, 0), Valid: true}
	// Holds 400 PLN = 100 EUR; 1000 EUR left over 10 months = 100 EUR = 400 PLN a month.
	got, ok := sn.scheduleAmount(wishID, "PLN", "auto", sql.NullFloat64{}, target, date, today)
	if !ok || !near(got, 400) {
		t.Fatalf("auto amount = %.2f (ok=%v), want 400 PLN", got, ok)
	}
	got, ok = sn.scheduleAmount(wishID, "PLN", "fixed", sql.NullFloat64{Float64: 250, Valid: true}, target, date, today)
	if !ok || !near(got, 250) {
		t.Fatalf("fixed amount = %.2f, want 250 as stored", got)
	}
	if _, ok := sn.scheduleAmount(wishID, "XYZ", "auto", sql.NullFloat64{}, target, date, today); ok {
		t.Fatal("unrated account currency: want no amount")
	}
}

// An amount given in the wish's currency lands on the account in its own,
// at today's rate; one in the account's stays as given.
func TestInAccount(t *testing.T) {
	f := newFixture(t)
	pln := f.account(t, "PLN", 1000)
	wish := f.wish(t, "EUR")
	ctx := context.Background()

	var want sql.NullFloat64
	if err := f.db.QueryRow(`SELECT round(100 * fx_rate('EUR', 'PLN', current_date), 2)`).Scan(&want); err != nil {
		t.Fatal(err)
	}
	if !want.Valid {
		t.Skip("no EUR→PLN rate today")
	}
	hundred := 100.0
	got, err := f.svc.inAccount(ctx, f.userID, wish, pln, accountAmount{WishAmount: &hundred})
	if err != nil || math.Abs(got-want.Float64) > 0.011 {
		t.Fatalf("€100 on a PLN account = %v (err %v), want %v zł", got, err, want.Float64)
	}
	if got, _ := f.svc.inAccount(ctx, f.userID, wish, pln, accountAmount{Amount: &hundred}); got != 100 {
		t.Fatalf("zł100 as given = %v", got)
	}
	if _, err := f.svc.inAccount(ctx, f.userID, wish, pln, accountAmount{Amount: &hundred, WishAmount: &hundred}); err != errOneAmount {
		t.Fatalf("both amounts: err = %v", err)
	}
}

// Losing the target date turns an automatic auto-save into a fixed one at
// the amount it was about to save; with nothing left to save it turns off.
func TestUpdateWish_SettlesAutoScheduleWithoutDate(t *testing.T) {
	f := newFixture(t)
	cash := f.account(t, "PLN", 5000)
	settle := func(t *testing.T, price float64) (mode string, amount sql.NullFloat64, active bool) {
		t.Helper()
		wish := f.wish(t, "PLN")
		date := time.Now().AddDate(1, 0, 0)
		if _, err := f.db.Exec(`UPDATE wishes SET target_date=$2 WHERE id=$1`, wish, date); err != nil {
			t.Fatal(err)
		}
		if _, err := f.db.Exec(`INSERT INTO wish_prices (wish_id, recorded_on, amount) VALUES ($1, current_date, $2)`, wish, price); err != nil {
			t.Fatal(err)
		}
		f.deposit(t, wish, cash, 100, false)
		if _, err := f.db.Exec(`INSERT INTO wish_schedules (wish_id, account_id, mode, day_of_month, active) VALUES ($1,$2,'auto',1,true)`, wish, cash); err != nil {
			t.Fatal(err)
		}
		f.call(f.svc.UpdateWish, http.MethodPatch, wish.String(), `{"name":"Wish"}`, http.StatusOK)
		if err := f.db.QueryRow(`SELECT mode, amount, active FROM wish_schedules WHERE wish_id=$1`, wish).Scan(&mode, &amount, &active); err != nil {
			t.Fatal(err)
		}
		return mode, amount, active
	}

	if mode, amount, active := settle(t, 1300); mode != "fixed" || !active || !near(amount.Float64, 100) {
		t.Errorf("1200 left over 12 months: mode=%s amount=%v active=%v, want fixed 100.00 active", mode, amount, active)
	}
	if mode, _, active := settle(t, 100); mode != "auto" || active {
		t.Errorf("price met: mode=%s active=%v, want auto turned off", mode, active)
	}
}
