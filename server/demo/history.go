package demo

import (
	"fmt"
	"math"
	"math/rand"
	"sort"
	"time"

	"github.com/devnyxie/relorum/bank"
)

// Bill is a fictional recurring payment, worded the way a Polish bank
// describes it so the merchant catalogue categorizes it and the importer
// clusters it into a payment series like a synced one.
type Bill struct {
	Day           int
	Party         string
	Purpose       string
	Amount        float64
	AmountJitter  float64
	Credit        bool
	AppendMonthOf bool // pay slips name the month worked
}

func (b Bill) Direction() string {
	if b.Credit {
		return "CRDT"
	}
	return "DBIT"
}

var (
	BillSalary      = Bill{Day: 10, Party: "NORTHWIND SP. Z O.O.", Purpose: "WYNAGRODZENIE", Amount: 8400, AmountJitter: 300, Credit: true, AppendMonthOf: true}
	BillRent        = Bill{Day: 5, Party: "Anna Zielinska", Purpose: "Przelew - wynajem mieszkania", Amount: 2900}
	BillElectricity = Bill{Day: 14, Party: "TAURON Sprzedaz Sp. z o.o.", Purpose: "Platnosc za fakture TAURON", Amount: 110, AmountJitter: 60}
	BillLoan        = Bill{Day: 20, Party: "Santander Consumer Bank S.A.", Purpose: "Spłaty raty - umowa 000000000001 PRZELEW ELIXIR", Amount: 640}
	BillInternet    = Bill{Day: 24, Party: "UPC POLSKA SP. Z O.O.", Purpose: "Platnosc za fakture UPC POLSKA", Amount: 79.99}
	BillMobile      = Bill{Day: 2, Party: "ORANGE POLSKA S.A.", Purpose: "Platnosc za fakture ORANGE POLSKA", Amount: 45}
	BillNetflix     = Bill{Day: 18, Party: "Netflix.com", Purpose: "Platnosc powtarzalna Netflix.com", Amount: 55}
	BillSpotify     = Bill{Day: 4, Party: "Spotify AB", Purpose: "Platnosc powtarzalna Spotify AB", Amount: 26.99}
)

var bills = []Bill{BillSalary, BillRent, BillElectricity, BillLoan, BillInternet, BillMobile, BillNetflix, BillSpotify}

// shop is everyday card spending: perWeek visits on average, each between
// min and max.
type shop struct {
	names    []string
	perWeek  float64
	min, max float64
}

var shops = []shop{
	{[]string{"ZABKA Z1021 K.1", "ZABKA Z2207 K.1", "ZABKA Z0815 K.2"}, 3, 4, 35},
	{[]string{"JMP S.A. BIEDRONKA 1042", "JMP S.A. BIEDRONKA 377"}, 1.5, 40, 220},
	{[]string{"CARREFOUR HIPERMARKET"}, 0.3, 60, 260},
	{[]string{"KEBAB KING", "PIZZA NAPOLI", "RESTAURACJA POD LIPA"}, 0.8, 25, 90},
	{[]string{"UBER EATS"}, 0.4, 45, 95},
	{[]string{"UBER *TRIP"}, 0.3, 18, 45},
	{[]string{"LIME*RIDE"}, 0.5, 5, 16},
	{[]string{"JAKDOJADE"}, 0.8, 4.4, 6},
	{[]string{"APTEKA SLONECZNA", "APTEKA NOWA"}, 0.3, 15, 70},
	{[]string{"ALLEGRO.PL"}, 0.4, 30, 210},
	{[]string{"LPP HOUSE"}, 0.08, 80, 240},
	{[]string{"STEAM PURCHASE"}, 0.08, 20, 120},
}

const (
	historyMonths  = 6
	historySeed    = 42
	openingBalance = 4200.0
)

// History is six fictional months of one account, ending yesterday: salary,
// bills and everyday spending with a coherent running balance. The same
// now gives the same history.
func History(now time.Time, currency, holder string) []bank.Transaction {
	r := rand.New(rand.NewSource(historySeed))
	end := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC).AddDate(0, 0, -1)
	start := time.Date(end.Year(), end.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -(historyMonths - 1), 0)

	var txns []bank.Transaction
	add := func(date time.Time, ref string, amount float64, b Bill, party, purpose string) {
		payer, payee := holder, party
		if b.Credit {
			payer, payee = party, holder
		}
		txns = append(txns, bank.Transaction{
			EntryReference:        ref,
			Status:                "BOOK",
			BookingDate:           date.Format("2006-01-02"),
			TransactionAmount:     bank.TransactionAmount{Currency: currency, Amount: fmt.Sprintf("%.2f", amount)},
			CreditDebitIndicator:  b.Direction(),
			Creditor:              bank.TransactionParty{Name: payee},
			Debtor:                bank.TransactionParty{Name: payer},
			RemittanceInformation: []string{purpose},
		})
	}

	for m := 0; m < historyMonths; m++ {
		month := start.AddDate(0, m, 0)
		for i, b := range bills {
			date := time.Date(month.Year(), month.Month(), b.Day, 0, 0, 0, 0, time.UTC)
			if date.After(end) {
				continue
			}
			purpose := b.Purpose
			if b.AppendMonthOf {
				purpose += date.AddDate(0, -1, 0).Format(" 01/2006")
			}
			add(date, fmt.Sprintf("demo-bill-%s-%d", date.Format("2006-01"), i), b.Amount+r.Float64()*b.AmountJitter, b, b.Party, purpose)
		}
	}

	n := 0
	for d := start; !d.After(end); d = d.AddDate(0, 0, 1) {
		for _, s := range shops {
			for visits := poisson(r, s.perWeek/7); visits > 0; visits-- {
				name := s.names[r.Intn(len(s.names))]
				amount := math.Round((s.min+r.Float64()*(s.max-s.min))*100) / 100
				purpose := fmt.Sprintf("PŁATNOŚĆ KARTĄ %.2f %s %s WARSZAWA", amount, currency, name)
				n++
				add(d, fmt.Sprintf("demo-card-%d", n), amount, Bill{}, name, purpose)
			}
		}
	}

	sort.SliceStable(txns, func(i, j int) bool { return txns[i].BookingDate < txns[j].BookingDate })
	balance := openingBalance
	for i := range txns {
		var v float64
		fmt.Sscanf(txns[i].TransactionAmount.Amount, "%f", &v)
		if txns[i].CreditDebitIndicator == "DBIT" {
			v = -v
		}
		balance += v
		txns[i].BalanceAfterTransaction = &bank.TransactionAmount{Currency: currency, Amount: fmt.Sprintf("%.2f", balance)}
	}
	return txns
}

func poisson(r *rand.Rand, lambda float64) int {
	limit, k, p := math.Exp(-lambda), 0, 1.0
	for {
		p *= r.Float64()
		if p <= limit {
			return k
		}
		k++
	}
}

// Scaled multiplies every amount and balance, for an account kept in a
// currency worth more per unit than the history's.
func Scaled(txns []bank.Transaction, scale float64) []bank.Transaction {
	out := make([]bank.Transaction, len(txns))
	for i, t := range txns {
		t.TransactionAmount.Amount = scaledAmount(t.TransactionAmount.Amount, scale)
		if t.BalanceAfterTransaction != nil {
			b := *t.BalanceAfterTransaction
			b.Amount = scaledAmount(b.Amount, scale)
			t.BalanceAfterTransaction = &b
		}
		out[i] = t
	}
	return out
}

func scaledAmount(amount string, scale float64) string {
	var v float64
	fmt.Sscanf(amount, "%f", &v)
	return fmt.Sprintf("%.2f", v*scale)
}
