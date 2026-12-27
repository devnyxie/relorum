package expenses

import (
	"context"
	"log"
	"sort"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/moneyfmt"
	"github.com/devnyxie/relorum/scope"
	"github.com/devnyxie/relorum/user"
	"github.com/labstack/echo/v5"
)

type merchantAmount struct {
	// "" when nothing names it, as with cash spent but never logged.
	Name   string `json:"name"`
	Amount string `json:"amount"`
	// Payments leaves out what isn't a transaction, so it can be 0.
	Payments int `json:"payments"`
}

type categoryMerchants struct {
	Category  string           `json:"category"`
	Merchants []merchantAmount `json:"merchants"`
}

type monthMerchants struct {
	Month      string              `json:"month"`
	ByCategory []categoryMerchants `json:"by_category"`
}

type merchantsResponse struct {
	Months []monthMerchants `json:"months"`
}

// byMerchant breaks byMonthAndCategory's amounts down by merchant, biggest
// first. Months and categories without spend are left out.
func (l spendLedger) byMerchant(from, to time.Time) []monthMerchants {
	type total struct {
		amount   float64
		payments int
	}
	months := map[string]map[string]map[string]*total{}
	for _, tx := range l.transactions {
		if !inRange(tx.bookingDate, from, to) || !tx.isEligibleSpend() {
			continue
		}
		month := monthKey(tx.bookingDate)
		if months[month] == nil {
			months[month] = map[string]map[string]*total{}
		}
		if months[month][tx.category] == nil {
			months[month][tx.category] = map[string]*total{}
		}
		sum := months[month][tx.category][tx.name]
		if sum == nil {
			sum = &total{}
			months[month][tx.category][tx.name] = sum
		}
		sum.amount += tx.amount
		if !tx.adjustment {
			sum.payments++
		}
	}

	out := make([]monthMerchants, 0, len(months))
	for _, month := range sortedKeys(months) {
		m := monthMerchants{Month: month}
		for _, category := range sortedKeys(months[month]) {
			totals := months[month][category]
			names := sortedKeys(totals)
			sort.SliceStable(names, func(i, j int) bool { return totals[names[i]].amount > totals[names[j]].amount })
			c := categoryMerchants{Category: category}
			for _, name := range names {
				c.Merchants = append(c.Merchants, merchantAmount{Name: name, Amount: moneyfmt.FormatAmount(totals[name].amount), Payments: totals[name].payments})
			}
			m.ByCategory = append(m.ByCategory, c)
		}
		out = append(out, m)
	}
	return out
}

func sortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

func (s *Service) computeMerchants(ctx context.Context, sc scope.Scope, now time.Time) ([]monthMerchants, error) {
	w := windowAt(now)
	ledger, _, err := s.viewLedger(ctx, sc, w, dateOnly(now))
	if err != nil {
		return nil, err
	}
	return ledger.byMerchant(ledger.firstFullMonth(w), w.monthEnd), nil
}

// GetExpensesMerchants - GET /bank/expenses/merchants?bank=<connection id> -
// wrapped in requireAuth. Who the monthly trend's categories were paid to;
// it adds up to that trend because both read the same ledger.
func (s *Service) GetExpensesMerchants(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	sc, ok, err := s.viewScope(c, userID)
	if !ok {
		return err
	}
	months, err := s.computeMerchants(c.Request().Context(), sc, time.Now().In(user.Location(s.DB, userID)))
	if err != nil {
		log.Println("Error computing expenses merchants:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, merchantsResponse{Months: months})
}
