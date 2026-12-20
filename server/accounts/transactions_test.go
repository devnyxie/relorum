package accounts

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/notes"
	"github.com/devnyxie/relorum/user"
)

func TestLoggedTransactions(t *testing.T) {
	db := testDB(t)
	svc := NewService(db, fx.NewService(db))
	me, other := testUser(t, db), testUser(t, db)
	bank := bankAccount(t, db, me)
	cash, err := svc.Create(me, "Cash", "PLN", 100)
	if err != nil {
		t.Fatal(err)
	}
	today := user.Today(db, me).Format(time.DateOnly)
	coffee := TransactionInput{AccountID: cash, Direction: "out", Amount: 12.5, Date: today, Title: " Coffee  shop ", Category: strPtr("Dining")}

	id, err := svc.LogTransaction(me, coffee)
	if err != nil {
		t.Fatal(err)
	}
	balanceIs := func(want string) {
		t.Helper()
		list, err := svc.List(context.Background(), me)
		if err != nil {
			t.Fatal(err)
		}
		if got := find(t, list, cash); got.Balance == nil || *got.Balance != want {
			t.Fatalf("cash balance = %v, want %s", got.Balance, want)
		}
	}
	balanceIs("87.50")

	var title string
	if err := db.QueryRow(`SELECT clean_merchant_name FROM transactions WHERE id=$1`, id).Scan(&title); err != nil || title != "Coffee shop" {
		t.Errorf("title = %q (%v)", title, err)
	}

	coffee.Amount = 20
	if err := svc.EditTransaction(me, id, coffee); err != nil {
		t.Fatal(err)
	}
	balanceIs("80.00")

	// Restating the balance today covers what was logged before it.
	if err := svc.SetBalance(me, cash, 50); err != nil {
		t.Fatal(err)
	}
	balanceIs("50.00")

	for name, c := range map[string]struct {
		in  TransactionInput
		err error
	}{
		"bank account":  {TransactionInput{AccountID: bank, Direction: "out", Amount: 1, Date: today, Title: "x"}, errNotManual},
		"zero":          {TransactionInput{AccountID: cash, Direction: "out", Amount: 0, Date: today, Title: "x"}, errTxAmount},
		"future":        {TransactionInput{AccountID: cash, Direction: "out", Amount: 1, Date: "2999-01-01", Title: "x"}, errTxDate},
		"no title":      {TransactionInput{AccountID: cash, Direction: "out", Amount: 1, Date: today, Title: "  "}, errTxTitle},
		"bad direction": {TransactionInput{AccountID: cash, Direction: "sideways", Amount: 1, Date: today, Title: "x"}, errTxDirection},
		"bad category":  {TransactionInput{AccountID: cash, Direction: "out", Amount: 1, Date: today, Title: "x", Category: strPtr("Nope")}, errTxCategory},
	} {
		if _, err := svc.LogTransaction(me, c.in); !errors.Is(err, c.err) {
			t.Errorf("%s: err %v, want %v", name, err, c.err)
		}
	}

	if _, err := svc.LogTransaction(other, coffee); !errors.Is(err, errNotFound) {
		t.Errorf("logging on another user's account: %v", err)
	}
	if err := svc.EditTransaction(other, id, coffee); !errors.Is(err, errNotFound) {
		t.Errorf("editing another user's transaction: %v", err)
	}
	if err := svc.DeleteTransaction(other, id); !errors.Is(err, errTxNotFound) {
		t.Errorf("deleting another user's transaction: %v", err)
	}
	if err := svc.DeleteTransaction(me, id); err != nil {
		t.Fatal(err)
	}
	if err := svc.DeleteTransaction(me, id); !errors.Is(err, errTxNotFound) {
		t.Errorf("second delete: %v", err)
	}
}

func strPtr(s string) *string { return &s }

func TestLoggedTransactionNote(t *testing.T) {
	db := testDB(t)
	svc := NewService(db, fx.NewService(db))
	me, other := testUser(t, db), testUser(t, db)
	cash, err := svc.Create(me, "Cash", "PLN", 100)
	if err != nil {
		t.Fatal(err)
	}
	today := user.Today(db, me).Format(time.DateOnly)
	in := TransactionInput{AccountID: cash, Direction: "out", Amount: 40, Date: today, Title: "Decathlon", Note: "  running shoes + socks \n"}
	id, err := svc.LogTransaction(me, in)
	if err != nil {
		t.Fatal(err)
	}
	noteIs := func(want string) {
		t.Helper()
		var got string
		err := db.QueryRow(`SELECT body FROM transaction_notes WHERE transaction_id=$1`, id).Scan(&got)
		if want == "" {
			if !errors.Is(err, sql.ErrNoRows) {
				t.Fatalf("note = %q (%v), want none", got, err)
			}
			return
		}
		if err != nil || got != want {
			t.Fatalf("note = %q (%v), want %q", got, err, want)
		}
	}
	noteIs("running shoes + socks")

	if err := notes.Set(db, other, id, "mine now"); !errors.Is(err, notes.ErrNotFound) {
		t.Errorf("another user's note: err = %v", err)
	}
	if err := notes.Set(db, me, id, strings.Repeat("x", notes.MaxLength+1)); !errors.Is(err, notes.ErrTooLong) {
		t.Errorf("long note: err = %v", err)
	}
	noteIs("running shoes + socks")

	in.Note = ""
	if err := svc.EditTransaction(me, id, in); err != nil {
		t.Fatal(err)
	}
	noteIs("")

	if err := notes.Set(db, me, id, "back"); err != nil {
		t.Fatal(err)
	}
	if err := svc.DeleteTransaction(me, id); err != nil {
		t.Fatal(err)
	}
	var left int
	if err := db.QueryRow(`SELECT count(*) FROM transaction_notes WHERE transaction_id=$1`, id).Scan(&left); err != nil || left != 0 {
		t.Errorf("notes left after delete = %d (%v)", left, err)
	}
}
