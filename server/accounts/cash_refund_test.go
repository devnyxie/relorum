package accounts

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/refunds"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
)

func TestRefundInCash(t *testing.T) {
	db := testDB(t)
	svc, links := NewService(db, fx.NewService(db)), refunds.NewService(db)
	me, other := testUser(t, db), testUser(t, db)
	bank := bankAccount(t, db, me)
	cash, err := svc.Create(me, "Cash", "PLN", 100)
	if err != nil {
		t.Fatal(err)
	}
	today := user.Today(db, me)
	buy := func(amount float64) uuid.UUID {
		id := uuid.New()
		if _, err := db.Exec(`INSERT INTO transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, category, counterparty_name, created_at)
			SELECT $1, id, $5, $3, $4, currency, 'DBIT', 'Shopping', 'X-Kom', now() FROM accounts WHERE id = $2`,
			id, bank, today.AddDate(0, 0, -5), amount, id.String()); err != nil {
			t.Fatal(err)
		}
		return id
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
	of := func(id uuid.UUID) refunds.Refunds {
		t.Helper()
		out, err := links.Of(me, id)
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	day := func(d int) string { return today.AddDate(0, 0, d).Format(time.DateOnly) }

	// Handed over after the balance was last stated: cash grows.
	laptop := buy(689)
	if err := svc.RefundInCash(me, laptop, CashRefundInput{AccountID: &cash, Amount: 689, Date: day(0)}); err != nil {
		t.Fatal(err)
	}
	balanceIs("789.00")
	got := of(laptop)
	if got.Left != "0.00" || len(got.Links) != 1 || got.Links[0].Kind != refunds.KindLogged {
		t.Fatalf("laptop = %+v", got)
	}
	// Undoing it takes the logged cash away too.
	if err := links.Unlink(me, laptop, got.Links[0].ID); err != nil {
		t.Fatal(err)
	}
	balanceIs("100.00")

	// Before the stated balance: that already holds it.
	if err := svc.RefundInCash(me, laptop, CashRefundInput{AccountID: &cash, Amount: 300, Date: day(-3)}); err != nil {
		t.Fatal(err)
	}
	balanceIs("100.00")
	if left := of(laptop).Left; left != "389.00" {
		t.Errorf("left = %s", left)
	}

	// No account: capped at what's left, and nothing moves.
	if err := svc.RefundInCash(me, laptop, CashRefundInput{Amount: 500, Date: day(0)}); err != nil {
		t.Fatal(err)
	}
	balanceIs("100.00")
	got = of(laptop)
	if got.Left != "0.00" || len(got.Links) != 2 {
		t.Fatalf("with untracked = %+v", got)
	}
	if err := svc.RefundInCash(me, laptop, CashRefundInput{AccountID: &cash, Amount: 5, Date: day(0)}); !errors.Is(err, refunds.ErrNothingLeft) {
		t.Errorf("over-refunding: %v", err)
	}
	balanceIs("100.00")
	for _, l := range got.Links {
		if l.Kind != refunds.KindUntracked {
			continue
		}
		if err := links.RemoveUntracked(other, laptop, l.ID); !errors.Is(err, refunds.ErrNotFound) {
			t.Errorf("someone else's: %v", err)
		}
		if err := links.RemoveUntracked(me, laptop, l.ID); err != nil {
			t.Fatal(err)
		}
	}
	if left := of(laptop).Left; left != "389.00" {
		t.Errorf("after removing = %s", left)
	}
	if err := svc.RefundInCash(other, laptop, CashRefundInput{Amount: 5, Date: day(0)}); !errors.Is(err, refunds.ErrNotFound) {
		t.Errorf("someone else's purchase: %v", err)
	}
}
