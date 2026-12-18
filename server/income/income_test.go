package income

import (
	"database/sql"
	"errors"
	"github.com/devnyxie/relorum/internal/testdb"
	"testing"
	"time"

	"github.com/devnyxie/relorum/flexible"
	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib"
)

func day(y int, m time.Month, d int) time.Time { return time.Date(y, m, d, 0, 0, 0, 0, time.UTC) }

// The real salary: the bank named the employer two ways, so it's split
// across two series, one of which also carries a 500 refund.
func TestSuggest_RealSalaryAcrossRenamedPayer(t *testing.T) {
	plain, withSuffix, cashback := uuid.MustParse("00000000-0000-0000-0000-00000000000a"),
		uuid.MustParse("00000000-0000-0000-0000-00000000000b"), uuid.MustParse("00000000-0000-0000-0000-00000000000c")
	pay := func(id uuid.UUID, d time.Time, amount float64) credit {
		return credit{series: id, date: d, amount: amount, currency: "PLN", payer: "Northwind"}
	}
	got := suggest([]credit{
		pay(withSuffix, day(2026, 6, 26), 17399.26),
		pay(plain, day(2026, 7, 28), 9546.87),
		pay(plain, day(2026, 8, 28), 9306.87),
		{series: cashback, date: day(2026, 8, 24), amount: 57.5, currency: "PLN", payer: "Bank"},
		{series: cashback, date: day(2026, 9, 13), amount: 57.5, currency: "PLN", payer: "Bank"},
		pay(plain, day(2026, 9, 28), 8875.87),
		pay(withSuffix, day(2026, 9, 30), 500),
		pay(withSuffix, day(2026, 10, 28), 8069.87),
	})
	if len(got) != 1 {
		t.Fatalf("got %d suggestions, want only the salary: %+v", len(got), got)
	}
	s := got[0]
	if s.FlexibleSchedule() != (flexible.Schedule{Kind: flexible.Monthly, Day: 28, Weekend: flexible.WeekendBefore}) {
		t.Errorf("schedule %+v, want the 28th, Friday before", s.FlexibleSchedule())
	}
	if len(s.SeriesIDs) != 2 || s.PaidCount != 5 || s.LastPaid != "2026-10-28" || s.Name != "Salary" || s.Payer != "Northwind" {
		t.Errorf("series %v, paid %d, last %s", s.SeriesIDs, s.PaidCount, s.LastPaid)
	}
	if s.TypicalAmount != 8875.87 {
		t.Errorf("typical %.2f, want the median of the last three", s.TypicalAmount)
	}
}

func TestSource_Validate(t *testing.T) {
	d, bad := 28, 32
	cases := []struct {
		name string
		s    Source
		err  error
	}{
		{"monthly", Source{Name: " Salary ", Schedule: flexible.Monthly, DayOfMonth: &d}, nil},
		{"monthly without a day", Source{Name: "Salary", Schedule: flexible.Monthly}, ErrInvalidSchedule},
		{"day out of range", Source{Name: "Salary", Schedule: flexible.Monthly, DayOfMonth: &bad}, ErrInvalidSchedule},
		{"irregular drops a day", Source{Name: "Clients", Schedule: flexible.Irregular, DayOfMonth: &d}, nil},
		{"no name", Source{Name: "  ", Schedule: flexible.Irregular}, ErrInvalidName},
		{"unknown weekend rule", Source{Name: "x", Schedule: flexible.LastWorkingDay, WeekendRule: "sunday"}, ErrInvalidSchedule},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			s := c.s
			if err := s.validate(); !errors.Is(err, c.err) {
				t.Fatalf("err %v, want %v", err, c.err)
			}
			if c.err == nil && (s.WeekendRule == "" || (s.Schedule == flexible.Irregular && s.DayOfMonth != nil)) {
				t.Errorf("not normalized: %+v", s)
			}
		})
	}
}

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	db := testdb.Open(t)
	return db
}

func testUser(t *testing.T, db *sql.DB) uuid.UUID {
	t.Helper()
	id := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO users (id, email, first_name, last_name, primary_currency) VALUES ($1,$2,'Income','Test','PLN')`,
		id, "income-test-"+id.String()+"@example.invalid",
	); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Exec(`DELETE FROM users WHERE id=$1`, id) })
	return id
}

// testSeries makes a recurring payment on a fresh bank account of userID's
// (cascading away with the user).
func testSeries(t *testing.T, db *sql.DB, userID uuid.UUID, direction string) uuid.UUID {
	t.Helper()
	connID, accountID := uuid.New(), uuid.New()
	if _, err := db.Exec(
		`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, created_at)
		 VALUES ($1,$2,'Test Bank','PL',$3,now())`, connID, userID, uuid.NewString(),
	); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(
		`INSERT INTO accounts (kind, color, id, connection_id, user_id, account_uid, currency, created_at)
		 VALUES ('bank', 'blue', $1,$2,$3,$4,'PLN',now())`, accountID, connID, userID, uuid.NewString(),
	); err != nil {
		t.Fatal(err)
	}
	var id uuid.UUID
	if err := db.QueryRow(
		`INSERT INTO payment_series (user_id, account_id, fingerprint, direction, currency, amount_mean, occurrence_count, first_seen, last_seen)
		 VALUES ($1, $2, $3, $4, 'PLN', 9000, 2, current_date - 30, current_date) RETURNING id`,
		userID, accountID, "test-"+uuid.NewString(), direction,
	).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func TestSave_RoundTripAndOwnership(t *testing.T) {
	db := testDB(t)
	me, other := testUser(t, db), testUser(t, db)
	salary, bill := testSeries(t, db, me, "CRDT"), testSeries(t, db, me, "DBIT")
	theirs := testSeries(t, db, other, "CRDT")
	d := 28

	saved, err := Save(db, me, Source{Name: "Salary", Schedule: flexible.Monthly, DayOfMonth: &d, WeekendRule: flexible.WeekendBefore, SeriesIDs: []uuid.UUID{salary}})
	if err != nil {
		t.Fatal(err)
	}
	list, err := List(db, me)
	if err != nil || len(list) != 1 || len(list[0].SeriesIDs) != 1 || list[0].SeriesIDs[0] != salary || *list[0].DayOfMonth != 28 {
		t.Fatalf("list %+v %v", list, err)
	}

	for name, series := range map[string]uuid.UUID{"money out": bill, "another user's": theirs} {
		saved.SeriesIDs = []uuid.UUID{series}
		if _, err := Save(db, me, saved); !errors.Is(err, ErrInvalidSeries) {
			t.Errorf("linking %s series: err %v, want ErrInvalidSeries", name, err)
		}
	}
	if _, err := Save(db, other, Source{ID: saved.ID, Name: "Mine now", Schedule: flexible.Irregular}); !errors.Is(err, ErrNotFound) {
		t.Errorf("editing another user's income: err %v", err)
	}
	if _, err := Save(db, me, Source{Name: "Second", Schedule: flexible.Irregular, SeriesIDs: []uuid.UUID{salary}}); !errors.Is(err, ErrInvalidSeries) {
		t.Errorf("one series, two incomes: err %v", err)
	}

	setup, err := Setup(db, me)
	if err != nil || len(setup) != 1 || setup[0].Schedule.Weekend != flexible.WeekendBefore || setup[0].Series[0] != salary.String() {
		t.Errorf("setup %+v %v", setup, err)
	}
	if err := Delete(db, me, saved.ID); err != nil {
		t.Fatal(err)
	}
	if err := Delete(db, me, saved.ID); !errors.Is(err, ErrNotFound) {
		t.Errorf("second delete: %v", err)
	}
}

// addCredits books pay into series on the given days ago.
func addCredits(t *testing.T, db *sql.DB, series uuid.UUID, amount float64, daysAgo ...int) {
	t.Helper()
	for _, d := range daysAgo {
		if _, err := db.Exec(
			`INSERT INTO transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, series_id, created_at)
			 SELECT gen_random_uuid(), ps.account_id, gen_random_uuid()::text, current_date - $2::int, $3, 'PLN', 'CRDT', 'Northwind', ps.id, now()
			 FROM payment_series ps WHERE ps.id = $1`,
			series, d, amount,
		); err != nil {
			t.Fatal(err)
		}
	}
}

func TestPayments_LinkedChoicesAndDismissals(t *testing.T) {
	db := testDB(t)
	me := testUser(t, db)
	salary := testSeries(t, db, me, "CRDT")
	addCredits(t, db, salary, 9000, 90, 60, 30)
	today := time.Now()

	choices, err := PaymentChoices(db, me, today)
	if err != nil || len(choices) != 1 || choices[0].Payer != "Northwind" || choices[0].PaidCount != 3 || choices[0].TypicalAmount != 9000 || choices[0].IncomeID != nil {
		t.Fatalf("choices %+v %v", choices, err)
	}

	if err := Dismiss(db, me, []uuid.UUID{salary}); err != nil {
		t.Fatal(err)
	}
	if got, err := Suggestions(db, me, today); err != nil || len(got) != 0 {
		t.Errorf("suggestions after dismissing: %+v %v", got, err)
	}

	saved, err := Save(db, me, Source{Name: "Salary", Schedule: flexible.Irregular, SeriesIDs: []uuid.UUID{salary}})
	if err != nil {
		t.Fatal(err)
	}
	var dismissed bool
	if err := db.QueryRow(`SELECT EXISTS (SELECT 1 FROM income_suggestion_dismissals WHERE series_id=$1)`, salary).Scan(&dismissed); err != nil || dismissed {
		t.Errorf("linking by hand kept the dismissal: %v %v", dismissed, err)
	}
	listed, err := ListWithPayments(db, me)
	if err != nil || len(listed) != 1 || len(listed[0].Payments) != 1 || *listed[0].Payments[0].IncomeID != saved.ID {
		t.Errorf("listed %+v %v", listed, err)
	}
}
