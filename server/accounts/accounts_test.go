package accounts

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"

	"github.com/devnyxie/relorum/fx"
	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/joho/godotenv"
)

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	_ = godotenv.Load("../.env")
	u, pass, host, port, name := os.Getenv("POSTGRES_USER"), os.Getenv("POSTGRES_PASSWORD"), os.Getenv("POSTGRES_HOST"), os.Getenv("POSTGRES_PORT"), os.Getenv("POSTGRES_DB")
	if u == "" || pass == "" || host == "" || port == "" || name == "" {
		t.Skip("Postgres connection env vars not set (see server/.env)")
	}
	db, err := sql.Open("pgx", fmt.Sprintf("postgres://%s:%s@%s:%s/%s?sslmode=disable", u, pass, host, port, name))
	if err != nil {
		t.Fatal(err)
	}
	if err := db.Ping(); err != nil {
		t.Skipf("Postgres not reachable: %v", err)
	}
	t.Cleanup(func() { db.Close() })
	return db
}

func testUser(t *testing.T, db *sql.DB) uuid.UUID {
	t.Helper()
	id := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO users (id, username, email, first_name, last_name, primary_currency) VALUES ($1,$2,$3,'Accounts','Test','PLN')`,
		id, "accounts-test-"+id.String(), "accounts-test-"+id.String()+"@example.invalid",
	); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Exec(`DELETE FROM users WHERE id=$1`, id) })
	return id
}

func bankAccount(t *testing.T, db *sql.DB, userID uuid.UUID) uuid.UUID {
	t.Helper()
	connID, accountID := uuid.New(), uuid.New()
	if _, err := db.Exec(
		`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, created_at) VALUES ($1,$2,'Test Bank','PL',$3,now())`,
		connID, userID, uuid.NewString(),
	); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(
		`INSERT INTO accounts (kind, color, id, connection_id, user_id, account_uid, name, currency, created_at) VALUES ('bank', 'blue', $1,$2,$3,$4,'Main','PLN',now())`,
		accountID, connID, userID, uuid.NewString(),
	); err != nil {
		t.Fatal(err)
	}
	return accountID
}

func find(t *testing.T, list []Account, id uuid.UUID) Account {
	t.Helper()
	for _, a := range list {
		if a.ID == id {
			return a
		}
	}
	t.Fatalf("account %s not listed in %+v", id, list)
	return Account{}
}

func TestManualAccountLifecycle(t *testing.T) {
	db := testDB(t)
	svc := NewService(db, fx.NewService(db))
	userID := testUser(t, db)
	bank := bankAccount(t, db, userID)

	cash, err := svc.Create(userID, "  Cash  ", "EUR", 120.5)
	if err != nil {
		t.Fatal(err)
	}
	list, err := svc.List(context.Background(), userID)
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 2 || list[0].ID != bank {
		t.Fatalf("list = %+v, want the bank account then the manual one", list)
	}
	got := find(t, list, cash)
	if got.Kind != "manual" || got.Name != "Cash" || got.Currency != "EUR" || got.Bank != nil || got.Balance == nil || *got.Balance != "120.50" {
		t.Fatalf("manual account = %+v", got)
	}

	if err := svc.SetBalance(userID, cash, 80); err != nil {
		t.Fatal(err)
	}
	if err := svc.Rename(userID, cash, "Wallet"); err != nil {
		t.Fatal(err)
	}
	list, _ = svc.List(context.Background(), userID)
	if got := find(t, list, cash); got.Name != "Wallet" || *got.Balance != "80.00" {
		t.Fatalf("after edits = %+v, want Wallet holding 80.00 (today's figure replaced)", got)
	}

	entries, err := svc.Balances(userID, cash)
	if err != nil || len(entries) != 1 || entries[0].Amount != "80.00" {
		t.Fatalf("balances = %+v (err %v), want today's 80.00 only", entries, err)
	}
	if _, err := svc.Balances(userID, bank); !errors.Is(err, errNotManual) {
		t.Fatalf("bank account balances: err = %v, want errNotManual", err)
	}

	if err := svc.Delete(userID, cash); err != nil {
		t.Fatal(err)
	}
	list, _ = svc.List(context.Background(), userID)
	if len(list) != 1 {
		t.Fatalf("after delete = %+v", list)
	}
}

func TestBankAccountsAreTheBanks(t *testing.T) {
	db := testDB(t)
	svc := NewService(db, fx.NewService(db))
	userID := testUser(t, db)
	bank := bankAccount(t, db, userID)

	for name, err := range map[string]error{
		"rename":  svc.Rename(userID, bank, "Mine"),
		"balance": svc.SetBalance(userID, bank, 1),
		"delete":  svc.Delete(userID, bank),
	} {
		if !errors.Is(err, errNotManual) {
			t.Errorf("%s: err = %v, want errNotManual", name, err)
		}
	}
	if err := svc.Delete(testUser(t, db), bank); !errors.Is(err, errNotFound) {
		t.Errorf("another user's account: err = %v, want errNotFound", err)
	}
}

func TestCreateValidates(t *testing.T) {
	db := testDB(t)
	svc := NewService(db, fx.NewService(db))
	userID := testUser(t, db)
	cases := []struct {
		name, currency string
		amount         float64
		want           error
	}{
		{"", "PLN", 1, errName},
		{"This name is far too long to fit the row ok", "PLN", 1, errName},
		{"Cash", "XYZ", 1, errCurrency},
		{"Cash", "PLN", 2e10, errAmount},
		{"Cash", "PLN", -1, errAmount},
	}
	for _, c := range cases {
		if _, err := svc.Create(userID, c.name, c.currency, c.amount); !errors.Is(err, c.want) {
			t.Errorf("Create(%q, %q, %v) err = %v, want %v", c.name, c.currency, c.amount, err, c.want)
		}
	}
}

// An account can't be deleted while a goal holds money on it or an active
// auto-save pays into it; history that nets to zero doesn't hold it back.
func TestDeleteWithGoals(t *testing.T) {
	cases := []struct {
		name         string
		contribs     []float64
		schedule     string // "", "active" or "paused"
		wantRefusal  string
		wantSetAside string
	}{
		{name: "holds money", contribs: []float64{40}, wantRefusal: "Trip holds 40.00 PLN on Cash", wantSetAside: "40.00"},
		{name: "moved off", contribs: []float64{250, -250}},
		{name: "active auto-save", schedule: "active", wantRefusal: "Auto-save for Trip goes into Cash"},
		{name: "paused auto-save", schedule: "paused"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			db := testDB(t)
			svc := NewService(db, fx.NewService(db))
			userID := testUser(t, db)
			cash, err := svc.Create(userID, "Cash", "PLN", 300)
			if err != nil {
				t.Fatal(err)
			}
			wallet, err := svc.Create(userID, "Wallet", "PLN", 300)
			if err != nil {
				t.Fatal(err)
			}
			var goalID uuid.UUID
			if err := db.QueryRow(`INSERT INTO goals (user_id, name, currency) VALUES ($1,'Trip','PLN') RETURNING id`, userID).Scan(&goalID); err != nil {
				t.Fatal(err)
			}
			for _, amount := range c.contribs {
				if _, err := db.Exec(`INSERT INTO goal_contributions (goal_id, account_id, amount, source) VALUES ($1,$2,$3,'manual')`, goalID, cash, amount); err != nil {
					t.Fatal(err)
				}
			}
			// Money elsewhere must survive the delete untouched.
			if _, err := db.Exec(`INSERT INTO goal_contributions (goal_id, account_id, amount, source) VALUES ($1,$2,250,'adjustment')`, goalID, wallet); err != nil {
				t.Fatal(err)
			}
			if c.schedule != "" {
				if _, err := db.Exec(
					`INSERT INTO goal_schedules (goal_id, account_id, amount, mode, day_of_month, active) VALUES ($1,$2,10,'fixed',1,$3)`,
					goalID, cash, c.schedule == "active",
				); err != nil {
					t.Fatal(err)
				}
			}

			err = svc.Delete(userID, cash)
			list, _ := svc.List(context.Background(), userID)
			if c.wantRefusal != "" {
				if !errors.Is(err, errInUse) || !strings.Contains(err.Error(), c.wantRefusal) {
					t.Fatalf("err = %v, want refusal containing %q", err, c.wantRefusal)
				}
				if c.wantSetAside != "" {
					if got := find(t, list, cash); got.SetAside != c.wantSetAside {
						t.Fatalf("set aside = %q, want %s", got.SetAside, c.wantSetAside)
					}
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if len(list) != 1 {
				t.Fatalf("after delete = %+v, want only Wallet", list)
			}
			if got := find(t, list, wallet); got.SetAside != "250.00" {
				t.Fatalf("wallet set aside = %q, want 250.00", got.SetAside)
			}
		})
	}
}

// New accounts take distinct palette colours; any of the user's accounts can
// be recoloured, only to a palette colour.
func TestAccountColors(t *testing.T) {
	db := testDB(t)
	svc := NewService(db, fx.NewService(db))
	userID := testUser(t, db)
	first, err := svc.Create(userID, "Cash", "PLN", 1)
	if err != nil {
		t.Fatal(err)
	}
	second, err := svc.Create(userID, "Jar", "PLN", 1)
	if err != nil {
		t.Fatal(err)
	}
	list, _ := svc.List(context.Background(), userID)
	a, b := find(t, list, first), find(t, list, second)
	if a.Color == "" || a.Color == b.Color {
		t.Fatalf("colours = %q, %q; want two different palette colours", a.Color, b.Color)
	}
	if err := svc.SetColor(userID, first, "mint"); err != nil {
		t.Fatal(err)
	}
	list, _ = svc.List(context.Background(), userID)
	if got := find(t, list, first).Color; got != "mint" {
		t.Fatalf("after recolour = %q, want mint", got)
	}
	if err := svc.SetColor(userID, first, "magenta"); !errors.Is(err, errColor) {
		t.Fatalf("unknown colour: err = %v, want errColor", err)
	}
	if err := svc.SetColor(testUser(t, db), first, "mint"); !errors.Is(err, errNotFound) {
		t.Fatalf("another user's account: err = %v, want errNotFound", err)
	}
}
