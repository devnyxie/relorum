package expenses

import (
	"testing"
	"time"

	"github.com/devnyxie/relorum/refunds"
	"github.com/google/uuid"
)

func TestRefundedPurchase_LeavesSpending(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)
	account := testBankAccount(t, db, userID)
	svc := newTestService(db)
	now := time.Now().UTC()

	seedTransaction(t, db, account, now, 1147, "DBIT", "Shopping", "", "")
	seedTransaction(t, db, account, now, 200, "DBIT", "Shopping", "", "")
	seedTransaction(t, db, account, now, 1200, "CRDT", "Shopping", "", "")
	find := func(amount float64) (id uuid.UUID) {
		if err := db.QueryRow(`SELECT id FROM transactions WHERE account_id=$1 AND amount=$2`, account, amount).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	if got := overview(t, svc, userID, now).ThisMonthSpend; got != 1347 {
		t.Fatalf("before linking: %v", got)
	}
	back := find(1200)
	for _, bought := range []uuid.UUID{find(1147), find(200)} {
		if err := refunds.NewService(db).Link(userID, bought, back); err != nil {
			t.Fatal(err)
		}
	}
	if got := overview(t, svc, userID, now).ThisMonthSpend; got != 147 {
		t.Fatalf("after linking: %v, want 147", got)
	}
}
