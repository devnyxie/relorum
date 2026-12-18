package goals

// Same convention as server/bank's tests: a real dev Postgres (server/.env),
// skipped if unreachable, each test on its own throwaway user.

import (
	"context"
	"database/sql"
	"github.com/devnyxie/relorum/internal/testdb"
	"math"
	"testing"
	"time"

	"github.com/devnyxie/relorum/balance"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/scope"
	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib"
)

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	db := testdb.Open(t)
	return db
}

type fixture struct {
	db     *sql.DB
	svc    *Service
	userID uuid.UUID
}

func newFixture(t *testing.T) fixture {
	t.Helper()
	db := testDB(t)
	userID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO users (id, email, first_name, last_name, primary_currency) VALUES ($1,$2,'Goals','Test','PLN')`,
		userID, "goals-test-"+userID.String()+"@example.invalid",
	); err != nil {
		t.Fatalf("creating test user: %v", err)
	}
	t.Cleanup(func() { db.Exec(`DELETE FROM users WHERE id=$1`, userID) })
	return fixture{db: db, svc: &Service{DB: db, FX: fx.NewService(db)}, userID: userID}
}

// account is a manual account holding balance in currency.
func (f fixture) account(t *testing.T, currency string, balance float64) uuid.UUID {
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

func (f fixture) goal(t *testing.T, currency string) uuid.UUID {
	t.Helper()
	id := uuid.New()
	if _, err := f.db.Exec(`INSERT INTO goals (id, user_id, name, currency) VALUES ($1,$2,$3,$4)`, id, f.userID, "Goal "+currency, currency); err != nil {
		t.Fatal(err)
	}
	return id
}

func (f fixture) deposit(t *testing.T, goalID, accountID uuid.UUID, amount float64, force bool) *reserveNeedsConfirmation {
	t.Helper()
	confirm, err := f.svc.setAside(f.userID, goalID, []holdingChange{{accountID: accountID, delta: amount}}, "manual", force)
	if err != nil {
		t.Fatal(err)
	}
	return confirm
}

func near(a, b float64) bool { return math.Abs(a-b) < 0.005 }

// Money set aside on a PLN account is exactly that many złoty for "safe to
// spend", whatever the goal's currency; only money in another currency
// converts.
func TestSetAside_StaysInTheAccountsCurrency(t *testing.T) {
	f := newFixture(t)
	pln, eur := f.account(t, "PLN", 1000), f.account(t, "EUR", 500)
	trip := f.goal(t, "EUR")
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
	goal := f.goal(t, "PLN")
	if confirm := f.deposit(t, goal, cash, 80, false); confirm != nil {
		t.Fatalf("80 of 100 free: got confirmation %+v", confirm)
	}
	confirm := f.deposit(t, goal, cash, 30, false)
	if confirm == nil || len(confirm.Accounts) != 1 || confirm.Accounts[0].AccountID != cash || confirm.Accounts[0].Free != "20.00" {
		t.Fatalf("30 with 20 free: confirmation = %+v, want the account with 20.00 free", confirm)
	}
	if confirm := f.deposit(t, goal, cash, 30, true); confirm != nil {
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

// A completed goal's money no longer counts as set aside.
func TestSetAside_CompletedGoalReleases(t *testing.T) {
	f := newFixture(t)
	cash := f.account(t, "PLN", 100)
	goal := f.goal(t, "PLN")
	f.deposit(t, goal, cash, 60, false)
	if _, err := f.db.Exec(`UPDATE goals SET completed_at=now() WHERE id=$1`, goal); err != nil {
		t.Fatal(err)
	}
	var n int
	if err := f.db.QueryRow(`SELECT count(*) FROM account_set_aside WHERE account_id=$1`, cash).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 0 {
		t.Errorf("completed goal still sets money aside")
	}
}

// Holdings are set per account; only differences become entries, and an
// account left out keeps what it holds.
func TestHoldingTargets(t *testing.T) {
	f := newFixture(t)
	a, b, c := f.account(t, "PLN", 1000), f.account(t, "PLN", 1000), f.account(t, "PLN", 1000)
	goal := f.goal(t, "PLN")
	f.deposit(t, goal, a, 100, false)
	f.deposit(t, goal, b, 50, false)

	changes, err := f.svc.holdingTargets(goal, map[uuid.UUID]float64{a: 40, b: 50, c: 25})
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

// An account outside the user's totals can't take goal money.
func TestSetAside_RejectsOthersAccounts(t *testing.T) {
	f := newFixture(t)
	other := newFixture(t)
	theirs := other.account(t, "PLN", 100)
	goal := f.goal(t, "PLN")
	if _, err := f.svc.setAside(f.userID, goal, []holdingChange{{accountID: theirs, delta: 10}}, "manual", true); err != errAccount {
		t.Fatalf("err = %v, want errAccount", err)
	}
}

// Auto-save works out the pace in the goal's currency and sets it aside in
// the account's.
func TestScheduleAmount_AutoConverts(t *testing.T) {
	today := time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC)
	goalID, accountID := uuid.New(), uuid.New()
	sn := &snapshot{
		today:           today,
		goalCurrency:    map[uuid.UUID]string{goalID: "EUR"},
		accountCurrency: map[uuid.UUID]string{accountID: "PLN"},
		held:            map[uuid.UUID]map[uuid.UUID]float64{goalID: {accountID: 400}},
		rates:           fx.NewTable(map[string]map[time.Time]float64{"PLN": {today: 4}}),
	}
	target := sql.NullFloat64{Float64: 1100, Valid: true}
	date := sql.NullTime{Time: today.AddDate(0, 10, 0), Valid: true}
	// Holds 400 PLN = 100 EUR; 1000 EUR left over 10 months = 100 EUR = 400 PLN a month.
	got, ok := sn.scheduleAmount(goalID, "PLN", "auto", sql.NullFloat64{}, target, date, today)
	if !ok || !near(got, 400) {
		t.Fatalf("auto amount = %.2f (ok=%v), want 400 PLN", got, ok)
	}
	got, ok = sn.scheduleAmount(goalID, "PLN", "fixed", sql.NullFloat64{Float64: 250, Valid: true}, target, date, today)
	if !ok || !near(got, 250) {
		t.Fatalf("fixed amount = %.2f, want 250 as stored", got)
	}
	if _, ok := sn.scheduleAmount(goalID, "XYZ", "auto", sql.NullFloat64{}, target, date, today); ok {
		t.Fatal("unrated account currency: want no amount")
	}
}

// An amount given in the goal's currency lands on the account in its own,
// at today's rate; one in the account's stays as given.
func TestInAccount(t *testing.T) {
	f := newFixture(t)
	pln := f.account(t, "PLN", 1000)
	goal := f.goal(t, "EUR")
	ctx := context.Background()

	var want sql.NullFloat64
	if err := f.db.QueryRow(`SELECT round(100 * fx_rate('EUR', 'PLN', current_date), 2)`).Scan(&want); err != nil {
		t.Fatal(err)
	}
	if !want.Valid {
		t.Skip("no EUR→PLN rate today")
	}
	hundred := 100.0
	got, err := f.svc.inAccount(ctx, f.userID, goal, pln, accountAmount{GoalAmount: &hundred})
	if err != nil || math.Abs(got-want.Float64) > 0.011 {
		t.Fatalf("€100 on a PLN account = %v (err %v), want %v zł", got, err, want.Float64)
	}
	if got, _ := f.svc.inAccount(ctx, f.userID, goal, pln, accountAmount{Amount: &hundred}); got != 100 {
		t.Fatalf("zł100 as given = %v", got)
	}
	if _, err := f.svc.inAccount(ctx, f.userID, goal, pln, accountAmount{Amount: &hundred, GoalAmount: &hundred}); err != errOneAmount {
		t.Fatalf("both amounts: err = %v", err)
	}
}

// Losing the target date turns an automatic auto-save into a fixed one at
// the amount it was about to save; with nothing left to save it turns off.
func TestSaveGoal_SettlesAutoScheduleWithoutDate(t *testing.T) {
	f := newFixture(t)
	cash := f.account(t, "PLN", 5000)
	settle := func(t *testing.T, target float64) (mode string, amount sql.NullFloat64, active bool) {
		t.Helper()
		goal := f.goal(t, "PLN")
		date := time.Now().AddDate(1, 0, 0)
		if _, err := f.db.Exec(`UPDATE goals SET target=$2, target_date=$3 WHERE id=$1`, goal, target, date); err != nil {
			t.Fatal(err)
		}
		f.deposit(t, goal, cash, 100, false)
		if _, err := f.db.Exec(`INSERT INTO goal_schedules (goal_id, account_id, mode, day_of_month, active) VALUES ($1,$2,'auto',1,true)`, goal, cash); err != nil {
			t.Fatal(err)
		}
		if err := f.svc.saveGoal(context.Background(), f.userID, goal, "Goal", nil, nil, target, nil, "PLN"); err != nil {
			t.Fatal(err)
		}
		if err := f.db.QueryRow(`SELECT mode, amount, active FROM goal_schedules WHERE goal_id=$1`, goal).Scan(&mode, &amount, &active); err != nil {
			t.Fatal(err)
		}
		return mode, amount, active
	}

	if mode, amount, active := settle(t, 1300); mode != "fixed" || !active || !near(amount.Float64, 100) {
		t.Errorf("1200 left over 12 months: mode=%s amount=%v active=%v, want fixed 100.00 active", mode, amount, active)
	}
	if mode, _, active := settle(t, 100); mode != "auto" || active {
		t.Errorf("target met: mode=%s active=%v, want auto turned off", mode, active)
	}
}
