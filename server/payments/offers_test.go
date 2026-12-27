package payments_test

import (
	"database/sql"
	"errors"
	"fmt"
	"math/rand"
	"testing"
	"time"

	"github.com/devnyxie/relorum/items"
	"github.com/devnyxie/relorum/payments"
	"github.com/google/uuid"
)

// Whatever the app offers to follow can be saved, and what it holds back
// really can't: every offer is saved for real, over random mixes of prices
// and items already following some of them.
func TestOffers_MatchWhatCanBeSaved(t *testing.T) {
	db := testDB(t)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	var offered, held, suggestions int
	for seed := int64(0); seed < 16; seed++ {
		rng := rand.New(rand.NewSource(seed))
		userID, accountID := testBankAccount(t, db)
		merchant := uuid.NullUUID{}
		if seed%2 == 0 {
			merchant = payeeMerchant(t, db, fmt.Sprintf("Test Offers %d", seed))
		}
		var series []uuid.UUID
		for i := 0; i < 6; i++ {
			price := 15 + rng.Float64()*20
			spread := []float64{0, 0, 0.1, 0.4}[rng.Intn(4)]
			var charges [][2]float64
			for n, start := 1+rng.Intn(4), 1+rng.Intn(20); n > 0; n-- {
				charges = append(charges, [2]float64{float64(start + 30*n), float64(int(price*(1+spread*rng.Float64())*100)) / 100})
			}
			series = append(series, payeeSeries(t, db, userID, accountID, merchant, "TEST OFFERS", charges...))
		}
		// A category the recurring-payment suggestions ask about.
		if _, err := db.Exec(`UPDATE transactions SET category='Subscriptions' WHERE account_id=$1`, accountID); err != nil {
			t.Fatal(err)
		}
		save := func(q items.Querier, source items.BankSource) error {
			_, err := items.CreateFromBank(q, userID, "subscription", "Offer", sql.NullString{}, items.Schedule{IntervalDays: 30}, "auto", source, today)
			return err
		}
		for _, id := range series[:rng.Intn(4)] {
			if err := save(db, items.BankSource{SeriesID: uuid.NullUUID{UUID: id, Valid: true}}); err != nil && !errors.Is(err, items.ErrRuleTaken) {
				t.Fatal(err)
			}
		}
		check := func(what string, source items.BankSource, want bool) {
			t.Helper()
			tx, err := db.Begin()
			if err != nil {
				t.Fatal(err)
			}
			defer tx.Rollback()
			err = save(tx, source)
			if err != nil && !errors.Is(err, items.ErrRuleTaken) {
				t.Fatal(err)
			}
			if got := err == nil; got != want {
				t.Errorf("seed %d: %s offered = %v, but saving it: %v", seed, what, want, err)
			}
			if want {
				offered++
			} else {
				held++
			}
		}
		payees, err := payments.BankPayees(db, userID, today)
		if err != nil {
			t.Fatal(err)
		}
		for _, p := range payees {
			for _, pay := range p.Payments {
				check("payment", items.BankSource{SeriesID: uuid.NullUUID{UUID: pay.SeriesID, Valid: true}}, true)
			}
			for _, b := range p.Bills {
				check("bill", items.BankSource{SeriesID: uuid.NullUUID{UUID: b.SeriesID, Valid: true}}, b.Item == nil && b.BlockedBy == nil)
			}
			if p.SeriesID != nil {
				check("everything", items.BankSource{SeriesID: uuid.NullUUID{UUID: *p.SeriesID, Valid: true}, Whole: true}, len(p.Followed) == 0)
			}
		}
		suggested, err := payments.Suggestions(db, userID)
		if err != nil {
			t.Fatal(err)
		}
		for _, id := range suggested {
			suggestions++
			check("suggestion", items.BankSource{SeriesID: uuid.NullUUID{UUID: id, Valid: true}}, true)
			if _, err := payments.BankBillPick(db, userID, id, today); err != nil {
				t.Errorf("seed %d: a suggestion doesn't open: %v", seed, err)
			}
		}
	}
	if offered < 50 || held < 15 || suggestions < 10 {
		t.Errorf("only %d offers, %d held back and %d suggestions: the mixes don't test much", offered, held, suggestions)
	}
	t.Logf("%d offers saved (%d suggestions), %d held back", offered, suggestions, held)
}
