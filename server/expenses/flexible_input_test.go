package expenses

import (
	"database/sql"
	"testing"
	"time"

	"github.com/devnyxie/relorum/flexible"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/income"
	"github.com/devnyxie/relorum/scope"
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
		`INSERT INTO bank_transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, status, series_id, created_at)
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
