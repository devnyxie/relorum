package flexible

import (
	"testing"
	"time"
)

func TestRefundedPurchaseIsNotEverydaySpending(t *testing.T) {
	today := time.Date(2026, 12, 28, 0, 0, 0, 0, time.UTC)
	var plain []Txn
	for d := 60; d >= 0; d-- {
		plain = append(plain, Txn{Date: today.AddDate(0, 0, -d), Amount: -50})
	}
	want, ok := everydaySpending(Known{Today: today, Txns: plain})
	if !ok {
		t.Fatal("no estimate")
	}
	with := append(append([]Txn{}, plain...),
		Txn{Date: today.AddDate(0, 0, -5), Amount: -300, Refunded: 300},
		Txn{Date: today.AddDate(0, 0, -2), Amount: 300, Refunded: 300})
	got, _ := everydaySpending(Known{Today: today, Txns: with})
	if got.rate != want.rate || got.spread != want.spread {
		t.Errorf("rate %v spread %v, want %v and %v", got.rate, got.spread, want.rate, want.spread)
	}
}

func TestClaimPay_RefundIsNotPay(t *testing.T) {
	day := time.Date(2026, 12, 10, 0, 0, 0, 0, time.UTC)
	txns := []Txn{
		{Date: day.AddDate(0, -1, 0), Amount: 5000},
		{Date: day, Amount: 5000, Refunded: 5000},
	}
	ClaimPay(txns, []Income{{ID: "job", Schedule: Schedule{Kind: Monthly, Day: 10}}})
	if txns[0].Income != "job" || txns[1].Income != "" {
		t.Errorf("claimed %q and %q", txns[0].Income, txns[1].Income)
	}
}
