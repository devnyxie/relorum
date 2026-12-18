package flexible

import (
	"testing"
	"time"
)

func TestInferSchedule(t *testing.T) {
	cases := []struct {
		name string
		paid []time.Time
		want Schedule
		ok   bool
	}{
		{
			"real salary: the 28th, Friday before a weekend",
			[]time.Time{date(2026, 6, 26), date(2026, 7, 28), date(2026, 8, 28), date(2026, 9, 28), date(2026, 10, 28)},
			Schedule{Kind: Monthly, Day: 28, Weekend: WeekendBefore}, true,
		},
		{
			"same day, no weekend in the way",
			[]time.Time{date(2026, 6, 10), date(2026, 7, 10), date(2026, 8, 10)},
			Schedule{Kind: Monthly, Day: 10, Weekend: WeekendStays}, true,
		},
		{
			"one month late is still the schedule",
			[]time.Time{date(2026, 6, 10), date(2026, 7, 13), date(2026, 8, 10), date(2026, 9, 10)},
			Schedule{Kind: Monthly, Day: 10, Weekend: WeekendStays}, true,
		},
		{
			"last working day",
			[]time.Time{date(2026, 7, 31), date(2026, 8, 31), date(2026, 9, 30), date(2026, 10, 30)},
			Schedule{Kind: LastWorkingDay}, true,
		},
		{
			"fortnightly",
			[]time.Time{date(2026, 9, 4), date(2026, 9, 18), date(2026, 10, 2), date(2026, 10, 16)},
			Schedule{Kind: EveryDays, Every: 14, Anchor: date(2026, 10, 16)}, true,
		},
		{
			"freelance has no schedule",
			[]time.Time{date(2026, 6, 3), date(2026, 7, 19), date(2026, 8, 7), date(2026, 9, 29)},
			Schedule{}, false,
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, ok := InferSchedule(c.paid)
			if ok != c.ok || (ok && got != c.want) {
				t.Errorf("got %+v %v, want %+v %v", got, ok, c.want, c.ok)
			}
		})
	}
}

func TestClaimPay(t *testing.T) {
	salary := Income{ID: "salary", Series: []string{"employer"}, Schedule: Schedule{Kind: Monthly, Day: 28, Weekend: WeekendBefore}}
	txns := []Txn{
		{Date: date(2026, 8, 28), Amount: 9306.87, Series: "employer"},
		{Date: date(2026, 9, 28), Amount: 8875.87, Series: "employer"},
		// Same employer, an expense refund: too small to be pay.
		{Date: date(2026, 9, 30), Amount: 500, Series: "employer"},
		{Date: date(2026, 10, 2), Amount: -40},
		// The bank renamed the payer: a new series, on the due date.
		{Date: date(2026, 10, 28), Amount: 8069.87, Series: "employer-16a"},
		// A big credit nowhere near payday is not pay.
		{Date: date(2026, 10, 12), Amount: 6000, Series: "friend"},
	}
	ClaimPay(txns, []Income{salary})
	want := []string{"salary", "salary", "", "", "salary", ""}
	for i, w := range want {
		if txns[i].Income != w {
			t.Errorf("%s %.2f: income %q, want %q", txns[i].Date.Format(time.DateOnly), txns[i].Amount, txns[i].Income, w)
		}
	}
}

func TestClaimPay_SideIncomeNeverTakesTheSalary(t *testing.T) {
	salary := Income{ID: "salary", Series: []string{"employer"}, Schedule: Schedule{Kind: Monthly, Day: 10}}
	side := Income{ID: "side", Series: []string{"client"}, Schedule: Schedule{Kind: Monthly, Day: 10}}
	txns := []Txn{
		{Date: date(2026, 9, 10), Amount: 900, Series: "client"},
		{Date: date(2026, 9, 10), Amount: 9000, Series: "employer"},
		{Date: date(2026, 10, 10), Amount: 9000, Series: "renamed"},
	}
	ClaimPay(txns, []Income{side, salary})
	if txns[0].Income != "side" || txns[1].Income != "salary" || txns[2].Income != "salary" {
		t.Errorf("got %q %q %q", txns[0].Income, txns[1].Income, txns[2].Income)
	}
}

func TestClaimPay_UnlinkedIncomeGoesByItsDueDates(t *testing.T) {
	salary := Income{ID: "salary", Schedule: Schedule{Kind: Monthly, Day: 10}}
	txns := []Txn{
		{Date: date(2026, 9, 10), Amount: 5000},
		{Date: date(2026, 9, 11), Amount: 40},
		{Date: date(2026, 9, 25), Amount: 3000},
		{Date: date(2026, 10, 9), Amount: 5100},
	}
	ClaimPay(txns, []Income{salary})
	want := []string{"salary", "", "", "salary"}
	for i, w := range want {
		if txns[i].Income != w {
			t.Errorf("%s %.2f: income %q, want %q", txns[i].Date.Format(time.DateOnly), txns[i].Amount, txns[i].Income, w)
		}
	}
}

func TestClaimPay_UnlinkedIncomeLeavesLinkedPayAlone(t *testing.T) {
	salary := Income{ID: "salary", Series: []string{"employer"}, Schedule: Schedule{Kind: Monthly, Day: 10}}
	side := Income{ID: "side", Schedule: Schedule{Kind: Monthly, Day: 12}}
	txns := []Txn{
		{Date: date(2026, 9, 10), Amount: 9000, Series: "employer"},
		{Date: date(2026, 9, 12), Amount: 800},
		{Date: date(2026, 10, 10), Amount: 9000, Series: "employer"},
		{Date: date(2026, 10, 12), Amount: 800},
	}
	ClaimPay(txns, []Income{side, salary})
	want := []string{"salary", "side", "salary", "side"}
	for i, w := range want {
		if txns[i].Income != w {
			t.Errorf("%s %.2f: income %q, want %q", txns[i].Date.Format(time.DateOnly), txns[i].Amount, txns[i].Income, w)
		}
	}
}

func TestKnown_AsOf(t *testing.T) {
	k := Known{Today: date(2026, 11, 5), Balance: 1000, Txns: []Txn{
		{Date: date(2026, 11, 1), Amount: -100},
		{Date: date(2026, 11, 3), Amount: -200},
		{Date: date(2026, 11, 5), Amount: 500},
	}}
	past := k.AsOf(date(2026, 11, 2))
	if past.Balance != 700 || len(past.Txns) != 1 || !past.Today.Equal(date(2026, 11, 2)) {
		t.Errorf("got balance %.0f with %d transactions", past.Balance, len(past.Txns))
	}
}
