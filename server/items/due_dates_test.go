package items_test

import (
	"database/sql"
	"errors"
	"testing"
	"time"

	"github.com/devnyxie/relorum/items"
	"github.com/google/uuid"
)

func iso(t time.Time) string { return t.Format("2006-01-02") }

// An overdue item stays overdue until it's paid: editing it, or creating it
// with a past due date, never moves the date or invents a payment.
func TestDueDate_OverdueSurvivesEdits(t *testing.T) {
	f := newBankFixture(t)
	price := 49.99
	dueOn := f.today.AddDate(0, 0, -40)
	id, err := items.CadenceCreate(f.db, f.userID, "subscription", "Streamly", "PLN", sql.NullString{}, &price, 30, dueOn, "auto")
	if err != nil {
		t.Fatal(err)
	}
	item := f.load(id)
	if item.PredictedNext == nil || *item.PredictedNext != iso(dueOn) || item.LastLogged != nil || len(item.History) != 0 {
		t.Fatalf("new item: due %v, last paid %v, history %d; want due %s, nothing paid", item.PredictedNext, item.LastLogged, len(item.History), iso(dueOn))
	}

	if err := items.CadenceUpdate(f.db, f.userID, id, "Streamly HD", sql.NullString{String: "note", Valid: true}, &price, items.CadenceSchedule{}, "auto"); err != nil {
		t.Fatal(err)
	}
	if item := f.load(id); *item.PredictedNext != iso(dueOn) {
		t.Fatalf("after rename: due %s, want still %s", *item.PredictedNext, iso(dueOn))
	}

	if _, err := items.CadenceLogEvent(f.db, f.userID, id, f.today, &price, sql.NullString{}, f.today); err != nil {
		t.Fatalf("logging the owed payment: %v", err)
	}
	if item := f.load(id); *item.PredictedNext != iso(f.today.AddDate(0, 0, 30)) {
		t.Fatalf("after paying: due %s, want %s", *item.PredictedNext, iso(f.today.AddDate(0, 0, 30)))
	}
	var cycle *items.OnceCycleError
	if _, err := items.CadenceLogEvent(f.db, f.userID, id, f.today, &price, sql.NullString{}, f.today); !errors.As(err, &cycle) {
		t.Fatalf("second payment in one cycle: err = %v, want OnceCycleError", err)
	}
}

// The due date follows the latest payment, not the latest one logged, and
// falls back to the first due date when every payment is removed.
func TestDueDate_FollowsPayments(t *testing.T) {
	f := newBankFixture(t)
	price := 10.0
	firstDue := f.today.AddDate(0, 0, 5)
	id, err := items.CadenceCreate(f.db, f.userID, "obligation", "Rent", "PLN", sql.NullString{}, &price, 30, firstDue, "auto")
	if err != nil {
		t.Fatal(err)
	}
	newer := f.today.AddDate(0, 0, -2)
	older := f.today.AddDate(0, 0, -20)
	for _, on := range []time.Time{newer, older} {
		if _, err := items.InsertEvent(f.db, id, on, "payment", &price, sql.NullString{}); err != nil {
			t.Fatal(err)
		}
	}
	item := f.load(id)
	if *item.PredictedNext != iso(newer.AddDate(0, 0, 30)) || *item.LastLogged != iso(newer) {
		t.Fatalf("due %s, last paid %v; want %s after %s", *item.PredictedNext, *item.LastLogged, iso(newer.AddDate(0, 0, 30)), iso(newer))
	}

	interval := 14
	if err := items.CadenceUpdate(f.db, f.userID, id, "Rent", sql.NullString{}, &price, items.CadenceSchedule{IntervalDays: &interval}, "auto"); err != nil {
		t.Fatal(err)
	}
	if item := f.load(id); *item.PredictedNext != iso(newer.AddDate(0, 0, 14)) {
		t.Fatalf("after interval change: due %s, want %s", *item.PredictedNext, iso(newer.AddDate(0, 0, 14)))
	}

	for _, e := range f.load(id).History {
		if !e.Deletable {
			t.Fatalf("history row %s not deletable", e.Date)
		}
		if err := items.CadenceDeleteEvent(f.db, f.userID, id, e.ID); err != nil {
			t.Fatal(err)
		}
	}
	if item := f.load(id); *item.PredictedNext != iso(firstDue) || item.LastLogged != nil {
		t.Fatalf("with no payments: due %s, last paid %v; want the first due date %s", *item.PredictedNext, item.LastLogged, iso(firstDue))
	}
}

// Resubscribing to a bank-fed subscription records no payment (the charge
// will), so it's due on the resubscribe day rather than overdue from the
// last charge before the break.
func TestDueDate_BankFedResubscribe(t *testing.T) {
	f := newBankFixture(t)
	interval := 30.0
	bill, _ := f.series(uuid.NullUUID{}, 39.99, &interval, 120, 90)
	item := f.item("subscription", items.BankSource{SeriesID: valid(bill)})
	if want := iso(f.today.AddDate(0, 0, -90+30)); item.PredictedNext == nil || *item.PredictedNext != want {
		t.Fatalf("before the break: due %v, want %s", item.PredictedNext, want)
	}

	cancelledOn := f.today.AddDate(0, 0, -80)
	if err := items.End(f.db, f.userID, item.ID, items.EndingInput{EndsOn: cancelledOn, CancelledOn: &cancelledOn}, f.today); err != nil {
		t.Fatal(err)
	}
	if err := items.Resume(f.db, f.userID, item.ID, f.today, f.today); err != nil {
		t.Fatal(err)
	}
	if got := f.load(item.ID); got.PredictedNext == nil || *got.PredictedNext != iso(f.today) || charges(got) != 2 {
		t.Fatalf("after resubscribe: due %v, charges %d; want due today with the 2 old charges", got.PredictedNext, charges(got))
	}
}

// A manual item's first due date can be corrected until something is paid;
// then the next date is counted from the payment.
func TestDueDate_FirstDueEditableUntilPaid(t *testing.T) {
	f := newBankFixture(t)
	price := 48.0
	id, err := items.CadenceCreate(f.db, f.userID, "subscription", "Manual", "PLN", sql.NullString{}, &price, 30, f.today.AddDate(0, 0, 30), "auto")
	if err != nil {
		t.Fatal(err)
	}
	first := f.today.AddDate(0, 0, 12)
	edit := func() error {
		return items.CadenceUpdate(f.db, f.userID, id, "Manual", sql.NullString{}, &price, items.CadenceSchedule{FirstDue: &first}, "auto")
	}
	if err := edit(); err != nil {
		t.Fatal(err)
	}
	if got := f.load(id); got.PredictedNext == nil || *got.PredictedNext != first.Format("2006-01-02") || got.IntervalSet {
		t.Errorf("next = %v (interval set %v), want %s", got.PredictedNext, got.IntervalSet, first.Format("2006-01-02"))
	}
	if _, err := items.CadenceLogEvent(f.db, f.userID, id, f.today.AddDate(0, 0, -5), &price, sql.NullString{}, f.today); err != nil {
		t.Fatal(err)
	}
	if err := edit(); err != items.ErrNextFromPayments {
		t.Errorf("err = %v, want ErrNextFromPayments", err)
	}
	if got, want := f.load(id), f.today.AddDate(0, 0, 25).Format("2006-01-02"); *got.PredictedNext != want {
		t.Errorf("next = %s, want %s", *got.PredictedNext, want)
	}
}
