package expenses

import (
	"database/sql"
	"errors"
	"testing"
	"time"

	"github.com/devnyxie/relorum/flexible"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/income"
	"github.com/devnyxie/relorum/scope"
	"github.com/devnyxie/relorum/wallet"
	"github.com/google/uuid"
)

func seedSeries(t *testing.T, db *sql.DB, userID, accountID uuid.UUID, direction string) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	if err := db.QueryRow(
		`INSERT INTO payment_series (user_id, account_id, fingerprint, direction, currency, amount_mean, occurrence_count, first_seen, last_seen)
		 VALUES ($1,$2,$3,$4,'PLN',1,2,current_date,current_date) RETURNING id`,
		userID, accountID, "flex-"+uuid.NewString(), direction,
	).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func seedTxn(t *testing.T, db *sql.DB, accountID uuid.UUID, day time.Time, amount float64, creditDebit, status string, series *uuid.UUID) uuid.UUID {
	t.Helper()
	id := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, status, series_id, created_at)
		 VALUES ($1,$2,$3,$4,$5,'PLN',$6,NULLIF($7,''),$8,now())`,
		id, accountID, uuid.NewString(), day.Format(time.DateOnly), amount, creditDebit, status, series,
	); err != nil {
		t.Fatal(err)
	}
	return id
}

// What Flexible reads from the database: bills by the item that owns the
// charge, pay through the income setup - including a renamed payer - and
// only booked rows.
func TestFlexibleKnown_ReadsBillsPayAndBookedRows(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	accountID := testBankAccount(t, db, userID)
	s := &Service{DB: db}

	employer := seedSeries(t, db, userID, accountID, "CRDT")
	renamed := seedSeries(t, db, userID, accountID, "CRDT")
	day := func(m time.Month, d int) time.Time { return time.Date(2026, m, d, 0, 0, 0, 0, time.UTC) }

	seedTxn(t, db, accountID, day(9, 28), 9000, "CRDT", "BOOK", &employer)
	seedTxn(t, db, accountID, day(10, 4), 3000, "DBIT", "BOOK", nil)
	rent := seedTxn(t, db, accountID, day(10, 4), 3000, "DBIT", "", nil)
	seedTxn(t, db, accountID, day(10, 12), 50, "DBIT", "PDNG", nil)
	seedTxn(t, db, accountID, day(10, 28), 8800, "CRDT", "BOOK", &renamed)

	itemID := uuid.New()
	if _, err := db.Exec(`INSERT INTO tracked_items (id, user_id, name, type, currency) VALUES ($1,$2,'Rent','obligation','PLN')`, itemID, userID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(
		`INSERT INTO item_events (id, item_id, occurred_at, kind, price, transaction_id) VALUES ($1,$2,$3,'payment',3000,$4)`,
		uuid.New(), itemID, day(10, 4), rent,
	); err != nil {
		t.Fatal(err)
	}
	d := 28
	if _, err := income.Save(db, userID, income.Source{
		Name: "Salary", Schedule: flexible.Monthly, DayOfMonth: &d, WeekendRule: flexible.WeekendBefore, SeriesIDs: []uuid.UUID{employer},
	}); err != nil {
		t.Fatal(err)
	}

	fresher := testBankAccount(t, db, userID)
	for acc, synced := range map[uuid.UUID]string{accountID: "2026-11-01 10:00", fresher: "2026-11-04 10:00"} {
		if _, err := db.Exec(`UPDATE accounts SET last_synced_at=$1 WHERE id=$2`, synced, acc); err != nil {
			t.Fatal(err)
		}
	}

	sc, err := scope.All(db, userID)
	if err != nil {
		t.Fatal(err)
	}
	in, err := s.flexibleKnown(sc, fx.NewTable(nil), day(11, 5), 1234)
	if err != nil {
		t.Fatal(err)
	}
	if want := time.Date(2026, 11, 1, 10, 0, 0, 0, time.UTC); !in.syncedAt.Equal(want) {
		t.Errorf("synced at %v, want the oldest account's %v", in.syncedAt, want)
	}
	k := in.known
	// Data ends on Oct 28: the projection starts there, not on Nov 5, so
	// the unsynced days aren't read as days without spending.
	if k.Balance != 1234 || !k.Today.Equal(day(10, 28)) || len(k.Setup.Income) != 1 {
		t.Fatalf("known %+v", k)
	}
	if len(k.Txns) != 4 {
		t.Fatalf("got %d transactions, want the 4 booked ones: %+v", len(k.Txns), k.Txns)
	}
	var pay, bills, everyday int
	for _, x := range k.Txns {
		switch {
		case x.Income != "":
			pay++
		case x.Bill == itemID.String():
			bills++
			if x.Amount != -3000 {
				t.Errorf("rent amount %.2f, want −3000", x.Amount)
			}
		default:
			everyday++
		}
	}
	if pay != 2 || bills != 1 || everyday != 1 {
		t.Errorf("pay %d bills %d everyday %d, want 2 1 1 (the renamed payer's salary is pay too)", pay, bills, everyday)
	}
	if in.billNames[itemID.String()] != "Rent" {
		t.Errorf("bill names %v", in.billNames)
	}
}

// externalID is a bank row's id at its bank; a row logged by hand has none.
func externalID(kind string) *string {
	if kind != "bank" {
		return nil
	}
	id := uuid.NewString()
	return &id
}

// Money moved reaches Flexible as such: by its category, with its payee,
// and a stated cash balance's changes as money into or out of cash. The
// projection still starts where the bank data ends, whatever was logged or
// stated by hand since.
func TestFlexibleKnown_ReadsMoneyMoved(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	bank := testBankAccount(t, db, userID)
	cash := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO accounts (kind, color, id, user_id, name, currency, created_at) VALUES ('manual', 'blue', $1, $2, 'Cash', 'PLN', now())`,
		cash, userID,
	); err != nil {
		t.Fatal(err)
	}
	day := func(d int) time.Time { return time.Date(2026, 11, d, 0, 0, 0, 0, time.UTC) }
	row := func(account uuid.UUID, kind string, d int, amount float64, creditDebit, category, payee string) {
		t.Helper()
		if _, err := db.Exec(
			`INSERT INTO transactions (id, account_id, account_kind, external_id, booking_date, amount, currency, credit_debit, category, counterparty_name, created_at)
			 VALUES ($1,$2,$3,$4,$5,$6,'PLN',$7,NULLIF($8,''),NULLIF($9,''),now())`,
			uuid.New(), account, kind, externalID(kind), day(d).Format(time.DateOnly), amount, creditDebit, category, payee,
		); err != nil {
			t.Fatal(err)
		}
	}
	row(bank, "bank", 2, 400, "DBIT", "Cash", "")
	row(bank, "bank", 5, 1000, "DBIT", "Transfer", "Anna")
	row(bank, "bank", 9, 1000, "CRDT", "Transfer", "Anna")
	row(bank, "bank", 10, 50, "DBIT", "Groceries", "Corner shop")
	row(cash, "manual", 15, 20, "DBIT", "Groceries", "Market")
	for d, amount := range map[int]float64{1: 100, 3: 500, 20: 150} {
		if _, err := db.Exec(`INSERT INTO account_balance_entries (account_id, recorded_on, amount) VALUES ($1,$2,$3)`, cash, day(d), amount); err != nil {
			t.Fatal(err)
		}
	}

	sc, err := scope.All(db, userID)
	if err != nil {
		t.Fatal(err)
	}
	in, err := (&Service{DB: db}).flexibleKnown(sc, fx.NewTable(nil), day(22), 0)
	if err != nil {
		t.Fatal(err)
	}
	k := in.known
	if !k.Today.Equal(day(10)) {
		t.Errorf("starts %s, want Nov 10: the bank's last day, not the cash logged on the 15th", k.Today.Format(time.DateOnly))
	}
	type seen struct {
		date   int
		amount float64
		move   wallet.Kind
		payee  string
	}
	var got []seen
	for _, x := range k.Txns {
		got = append(got, seen{x.Date.Day(), x.Amount, x.Move, x.Payee})
	}
	want := []seen{
		{2, -400, wallet.Cash, ""},
		{3, 400, wallet.Cash, ""}, // cash raised by the withdrawal: the opening 100 is no change
		{5, -1000, wallet.Transfer, "Anna"},
		{9, 1000, wallet.Transfer, "Anna"},
		{10, -50, wallet.NotMoved, "Corner shop"},
		{10, -330, wallet.Cash, ""}, // 500 → 150 on the 20th, less the 20 logged: dated where the bank data ends
		{15, -20, wallet.NotMoved, "Market"},
	}
	if len(got) != len(want) {
		t.Fatalf("got %+v", got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("transaction %d: %+v, want %+v", i, got[i], want[i])
		}
	}
}

// What the user said about a credit reaches Flexible: an answered pay
// counts as that income's whatever its payer, an answered extra stays
// income but pays no date. Nobody can answer for another user's credit.
func TestFlexibleKnown_ReadsPayAnswers(t *testing.T) {
	db := testDB(t)
	userID, otherID := testUser(t, db), testUser(t, db)
	accountID := testBankAccount(t, db, userID)
	theirAccount := testBankAccount(t, db, otherID)
	day := func(m time.Month, d int) time.Time { return time.Date(2026, m, d, 0, 0, 0, 0, time.UTC) }

	employer := seedSeries(t, db, userID, accountID, "CRDT")
	seedTxn(t, db, accountID, day(11, 27), 8000, "CRDT", "BOOK", &employer)
	early := seedTxn(t, db, accountID, day(12, 22), 8000, "CRDT", "BOOK", nil)
	bonus := seedTxn(t, db, accountID, day(12, 15), 8000, "CRDT", "BOOK", &employer)
	spent := seedTxn(t, db, accountID, day(12, 23), 50, "DBIT", "BOOK", nil)
	theirs := seedTxn(t, db, theirAccount, day(12, 22), 8000, "CRDT", "BOOK", nil)
	d := 28
	salary, err := income.Save(db, userID, income.Source{
		Name: "Salary", Schedule: flexible.Monthly, DayOfMonth: &d, WeekendRule: flexible.WeekendBefore, SeriesIDs: []uuid.UUID{employer},
	})
	if err != nil {
		t.Fatal(err)
	}

	if err := income.Answer(db, userID, salary.ID, early, true); err != nil {
		t.Fatal(err)
	}
	if err := income.Answer(db, userID, salary.ID, bonus, true); err != nil {
		t.Fatal(err)
	}
	// Answering again replaces the answer.
	if err := income.Answer(db, userID, salary.ID, bonus, false); err != nil {
		t.Fatal(err)
	}
	for name, txn := range map[string]uuid.UUID{"another user's credit": theirs, "money out": spent} {
		if err := income.Answer(db, userID, salary.ID, txn, true); !errors.Is(err, income.ErrInvalidCredit) {
			t.Errorf("%s: err %v, want ErrInvalidCredit", name, err)
		}
	}

	sc, err := scope.All(db, userID)
	if err != nil {
		t.Fatal(err)
	}
	in, err := (&Service{DB: db}).flexibleKnown(sc, fx.NewTable(nil), day(12, 23), 5000)
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]flexible.Txn{}
	for _, x := range in.known.Txns {
		got[x.ID] = x
	}
	if x := got[early.String()]; x.Income != salary.ID.String() || x.PayAnswer != flexible.AnsweredPay {
		t.Errorf("early pay %+v, want the salary's, answered pay", x)
	}
	if x := got[bonus.String()]; x.Income != salary.ID.String() || x.PayAnswer != flexible.AnsweredExtra {
		t.Errorf("bonus %+v, want the salary's, answered extra", x)
	}
}
