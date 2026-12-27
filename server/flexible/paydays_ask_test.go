package flexible

import (
	"fmt"
	"testing"
	"time"
)

func TestPaydays_AsksAboutEarlyPay(t *testing.T) {
	m28 := Schedule{Kind: Monthly, Day: 28, Weekend: WeekendBefore}
	inc := Income{ID: "salary", Schedule: m28, Series: []string{"employer"}}
	prod := []Txn{
		{Date: dd(2026, 6, 26), Amount: 17399.26, Series: "employer"},
		{Date: dd(2026, 7, 28), Amount: 9546.87, Series: "employer"},
		{Date: dd(2026, 8, 28), Amount: 9306.87, Series: "employer"},
		{Date: dd(2026, 9, 28), Amount: 8875.87, Series: "employer"},
		{Date: dd(2026, 10, 28), Amount: 8069.87, Series: "employer"},
		{Date: dd(2026, 11, 27), Amount: 8069.87, Series: "employer"},
		{Date: dd(2026, 11, 30), Amount: 3050, Series: "other"},
		{Date: dd(2026, 12, 22), Amount: 7994.65, Series: "employer"},
	}
	for _, c := range []struct {
		name  string
		today time.Time
		n     int
		ans   PayAnswer
		next  time.Time
		asks  bool
	}{
		{"prod-shaped, Dec 22", dd(2026, 12, 22), 8, Unanswered, dd(2027, 1, 28), true},
		{"prod-shaped, Dec 22, answered pay", dd(2026, 12, 22), 8, AnsweredPay, dd(2027, 1, 28), false},
		{"prod-shaped, Dec 22, answered extra", dd(2026, 12, 22), 8, AnsweredExtra, dd(2026, 12, 28), false},
		{"prod-shaped, Dec 29 (after due)", dd(2026, 12, 29), 8, Unanswered, dd(2027, 1, 28), false},
		{"prod-shaped, Dec 1", dd(2026, 12, 1), 7, Unanswered, dd(2026, 12, 28), false},
	} {
		txns := append([]Txn{}, prod[:c.n]...)
		txns[len(txns)-1].PayAnswer = c.ans
		for d := dd(2026, 6, 1); !d.After(c.today); d = d.AddDate(0, 0, 1) {
			txns = append(txns, Txn{Date: d, Amount: -100})
		}
		sortTxns(txns)
		k := Known{Today: c.today, Balance: 5000, Setup: Setup{Income: []Income{inc}}, Txns: txns}
		ClaimPay(k.Txns, k.Setup.Income)
		p, _ := Explain(k)
		ask := "no question"
		if p.EarlyPay != nil {
			ask = fmt.Sprintf("ASK: %.2f on %s - your %s pay, or extra?", p.EarlyPay.Amount, p.EarlyPay.Date.Format("Jan 02"), p.EarlyPay.Due.Format("Jan 02"))
		}
		t.Logf("ASK %-38s next %s | %s\n", c.name, p.NextPay.Format("Jan 02"), ask)
		if !p.NextPay.Equal(c.next) || (p.EarlyPay != nil) != c.asks {
			t.Errorf("%s: next %s, asks %v; want %s, %v", c.name, p.NextPay.Format(time.DateOnly), p.EarlyPay != nil, c.next.Format(time.DateOnly), c.asks)
		}
	}
}

func sortTxns(t []Txn) {
	for i := 1; i < len(t); i++ {
		for j := i; j > 0 && t[j].Date.Before(t[j-1].Date); j-- {
			t[j], t[j-1] = t[j-1], t[j]
		}
	}
}
