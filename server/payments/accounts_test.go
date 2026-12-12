package payments_test

import (
	"database/sql"
	"testing"
	"time"

	"github.com/devnyxie/relorum/payments"
	"github.com/google/uuid"
)

// anotherAccount gives the user a second bank, under their own name for it.
func anotherAccount(t *testing.T, db *sql.DB, userID uuid.UUID, bankName string) uuid.UUID {
	t.Helper()
	connID, accountID := uuid.New(), uuid.New()
	if _, err := db.Exec(
		`INSERT INTO bank_connections (id, user_id, aspsp_name, custom_name, aspsp_country, session_id, created_at) VALUES ($1,$2,'Other Bank',$3,'PL','sess2',now())`,
		connID, userID, bankName,
	); err != nil {
		t.Fatalf("creating connection: %v", err)
	}
	if _, err := db.Exec(
		`INSERT INTO accounts (kind, color, id, connection_id, user_id, account_uid, currency, created_at) VALUES ('bank', 'blue', $1,$2,$3,$4,'PLN',now())`,
		accountID, connID, userID, "acct-"+accountID.String(),
	); err != nil {
		t.Fatalf("creating account: %v", err)
	}
	return accountID
}

// A shop two accounts pay is offered per account, so an item can be one
// person's, and once for every account, for the household.
func TestBankPayees_ShopPerAccountAndForEveryAccount(t *testing.T) {
	db := testDB(t)
	userID, mine := testBankAccount(t, db)
	dads := anotherAccount(t, db, userID, "Dad's bank")
	shop := payeeMerchant(t, db, "Test Biedronka")
	payeeSeries(t, db, userID, mine, shop, "TEST BIEDRONKA", [2]float64{30, 25.99}, [2]float64{12, 31.40})
	payeeSeries(t, db, userID, dads, shop, "TEST BIEDRONKA", [2]float64{20, 18.20}, [2]float64{3, 44.10})

	payees, err := payments.BankPayees(db, userID, time.Now().UTC().Truncate(24*time.Hour))
	if err != nil {
		t.Fatalf("BankPayees: %v", err)
	}
	var perAccount []payments.Payee
	var everyAccount *payments.Payee
	for i, p := range payees {
		if p.Name != "Test Biedronka" {
			continue
		}
		if p.Account == nil {
			everyAccount = &payees[i]
		} else {
			perAccount = append(perAccount, p)
		}
	}
	if len(perAccount) != 2 {
		t.Fatalf("got %d per-account rows, want 2", len(perAccount))
	}
	for _, p := range perAccount {
		if p.ChargeCount != 2 {
			t.Errorf("account %s row has %d charges, want its own 2", p.Account.ID, p.ChargeCount)
		}
		if want := map[bool]string{true: "Dad's bank", false: "Test Bank"}[p.Account.ID == dads]; p.Account.Bank != want {
			t.Errorf("account %s bank = %q, want %q (the user's name for it, else the bank's)", p.Account.ID, p.Account.Bank, want)
		}
	}
	if everyAccount == nil || everyAccount.ChargeCount != 4 || everyAccount.MerchantID == nil {
		t.Fatalf("every-account row = %+v, want the shop with all 4 charges", everyAccount)
	}
}

// A series whose charges came from two accounts is two people's bills: the
// reconcile pass splits it, one series per account.
func TestReconcileSeries_SplitsASeriesAcrossAccounts(t *testing.T) {
	db := testDB(t)
	userID, mine := testBankAccount(t, db)
	dads := anotherAccount(t, db, userID, "Dad's bank")
	seriesID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO payment_series (id, user_id, fingerprint, direction, currency, amount_mean, first_seen, last_seen, status, account_id)
		 VALUES ($1,$2,'TEST SPOTIFY','DBIT','PLN',23.99,current_date,current_date,'open',$3)`,
		seriesID, userID, mine,
	); err != nil {
		t.Fatalf("creating series: %v", err)
	}
	for _, accountID := range []uuid.UUID{mine, mine, dads, dads} {
		txID := insertBankTransaction(t, db, accountID, 23.99)
		if _, err := db.Exec(`UPDATE bank_transactions SET fingerprint='TEST SPOTIFY', series_id=$1 WHERE id=$2`, seriesID, txID); err != nil {
			t.Fatalf("placing transaction: %v", err)
		}
	}

	if err := payments.NewService(db).ReconcileSeries(userID); err != nil {
		t.Fatalf("ReconcileSeries: %v", err)
	}

	rows, err := db.Query(
		`SELECT ps.account_id, count(*), bool_and(t.account_id = ps.account_id)
		 FROM payment_series ps JOIN bank_transactions t ON t.series_id = ps.id
		 WHERE ps.user_id = $1 GROUP BY ps.id, ps.account_id`, userID,
	)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	seen := map[uuid.UUID]int{}
	for rows.Next() {
		var accountID uuid.UUID
		var n int
		var own bool
		if err := rows.Scan(&accountID, &n, &own); err != nil {
			t.Fatal(err)
		}
		if !own {
			t.Errorf("series on %s holds another account's charges", accountID)
		}
		seen[accountID] += n
	}
	if len(seen) != 2 || seen[mine] != 2 || seen[dads] != 2 {
		t.Errorf("charges per account = %v, want 2 on each of two series", seen)
	}
}
