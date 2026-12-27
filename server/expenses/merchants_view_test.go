package expenses

import (
	"math"
	"reflect"
	"strconv"
	"testing"
	"time"
)

func TestSpendLedger_ByMerchant(t *testing.T) {
	at := func(m time.Month, d int) time.Time { return time.Date(2026, m, d, 0, 0, 0, 0, time.UTC) }
	debit := func(d time.Time, category, name string, amount float64) spendTx {
		return spendTx{bookingDate: d, category: category, name: name, amount: amount, creditDebit: "DBIT"}
	}
	transfer := debit(at(11, 5), "Dining", "Own account", 500)
	transfer.isInternalTransfer = true
	refund := debit(at(11, 6), "Dining", "Bistro", 20)
	refund.creditDebit = "CRDT"
	unlogged := debit(at(11, 30), "Cash", "", 70)
	unlogged.adjustment = true
	ledger := spendLedger{transactions: []spendTx{
		debit(at(11, 1), "Dining", "Cafe", 10), debit(at(11, 9), "Dining", "Bistro", 40.25), debit(at(11, 20), "Dining", "Cafe", 12.5),
		debit(at(12, 2), "Dining", "Cafe", 9), debit(at(10, 31), "Dining", "Cafe", 99),
		transfer, refund, unlogged,
	}}
	from, to := at(11, 1), at(12, 31)

	got := ledger.byMerchant(from, to)
	want := []monthMerchants{
		{Month: "2026-11", ByCategory: []categoryMerchants{
			{Category: "Cash", Merchants: []merchantAmount{{Name: "", Amount: "70.00", Payments: 0}}},
			{Category: "Dining", Merchants: []merchantAmount{{Name: "Bistro", Amount: "40.25", Payments: 1}, {Name: "Cafe", Amount: "22.50", Payments: 2}}},
		}},
		{Month: "2026-12", ByCategory: []categoryMerchants{{Category: "Dining", Merchants: []merchantAmount{{Name: "Cafe", Amount: "9.00", Payments: 1}}}}},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v\nwant %+v", got, want)
	}

	parse := func(s string) float64 { v, _ := strconv.ParseFloat(s, 64); return v }
	for i, point := range ledger.byMonthAndCategory(from, to) {
		for k, category := range point.ByCategory {
			var sum float64
			for _, m := range got[i].ByCategory[k].Merchants {
				sum += parse(m.Amount)
			}
			if math.Abs(sum-parse(category.Amount)) > 0.005 {
				t.Errorf("%s %s: merchants add up to %v, the category to %s", point.Month, category.Category, sum, category.Amount)
			}
		}
	}
}
