package payments_test

import (
	"database/sql"
	"testing"
	"time"

	"github.com/devnyxie/relorum/payments"
	"github.com/google/uuid"
)

func payeeMerchant(t *testing.T, db *sql.DB, name string) uuid.NullUUID {
	t.Helper()
	id := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO merchants (id, pattern, clean_name, default_category) VALUES ($1,$2,$3,'Groceries')`,
		id, "TEST-"+id.String(), name,
	); err != nil {
		t.Fatalf("creating merchant: %v", err)
	}
	t.Cleanup(func() {
		db.Exec(`UPDATE payment_series SET merchant_id=NULL WHERE merchant_id=$1`, id)
		db.Exec(`DELETE FROM merchants WHERE id=$1`, id)
	})
	return uuid.NullUUID{UUID: id, Valid: true}
}

// payeeSeries is one amount band with its charges, given newest-last as
// (days ago, amount) pairs.
func payeeSeries(t *testing.T, db *sql.DB, userID, accountID uuid.UUID, merchant uuid.NullUUID, fingerprint string, charges ...[2]float64) {
	t.Helper()
	seriesID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO payment_series (id, user_id, fingerprint, clean_name, direction, currency, amount_mean, first_seen, last_seen, category, status, merchant_id)
		 VALUES ($1,$2,$3,$3,'DBIT','PLN',$4,current_date,current_date,'Groceries','pending',$5)`,
		seriesID, userID, fingerprint, charges[0][1], merchant,
	); err != nil {
		t.Fatalf("creating series: %v", err)
	}
	for _, c := range charges {
		txID := uuid.New()
		if _, err := db.Exec(
			`INSERT INTO bank_transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, series_id, created_at)
			 VALUES ($1,$2,$3,$4,$5,'PLN','DBIT','Test',$6,now())`,
			txID, accountID, "ext-"+txID.String(), time.Now().UTC().AddDate(0, 0, -int(c[0])).Format("2006-01-02"), c[1], seriesID,
		); err != nil {
			t.Fatalf("creating transaction: %v", err)
		}
	}
}

// The real shapes from a real account: a supermarket's charges land in
// bands that look rhythmic by chance, a monthly bill seen only twice, and
// two purchases at an optician.
func TestBankPayees_ClassifiesBillsShopsAndRareBuys(t *testing.T) {
	db := testDB(t)
	userID, accountID := testBankAccount(t, db)

	shop := payeeMerchant(t, db, "Test Biedronka")
	payeeSeries(t, db, userID, accountID, shop, "TEST BIEDRONKA", [2]float64{72, 25.99}, [2]float64{57, 28.75}, [2]float64{44, 23.86})
	payeeSeries(t, db, userID, accountID, shop, "TEST BIEDRONKA", [2]float64{40, 12.05}, [2]float64{37, 12.05}, [2]float64{20, 12.05})
	payeeSeries(t, db, userID, accountID, payeeMerchant(t, db, "Test Netflix"), "TEST NETFLIX", [2]float64{40, 55}, [2]float64{10, 55})
	payeeSeries(t, db, userID, accountID, uuid.NullUUID{}, "TEST OPTYK", [2]float64{51, 600}, [2]float64{48, 524.07})

	payees, err := payments.BankPayees(db, userID, time.Now().UTC().Truncate(24*time.Hour))
	if err != nil {
		t.Fatalf("BankPayees: %v", err)
	}
	byName := map[string]payments.Payee{}
	for _, p := range payees {
		byName[p.Name] = p
	}

	if p := byName["Test Netflix"]; p.Kind != "bills" || len(p.Bills) != 1 {
		t.Errorf("Netflix: kind %q with %d bills, want one bill", p.Kind, len(p.Bills))
	}
	shopPayee := byName["Test Biedronka"]
	if shopPayee.Kind != "shop" || shopPayee.MerchantID == nil {
		t.Errorf("Biedronka: kind %q, followable %v, want a followable shop", shopPayee.Kind, shopPayee.MerchantID != nil)
	}
	// The repeat comes first, then each other amount on its own, newest first.
	var got []float64
	for _, a := range shopPayee.Amounts {
		got = append(got, a.Amount)
	}
	want := []float64{12.05, 23.86, 28.75, 25.99}
	if len(got) != len(want) || len(shopPayee.Amounts[0].Charges) != 3 {
		t.Fatalf("Biedronka amounts = %v (first has %d charges), want %v with 12.05 three times", got, len(shopPayee.Amounts[0].Charges), want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("Biedronka amounts = %v, want %v", got, want)
			break
		}
	}
	if p := byName["TEST OPTYK"]; p.Kind != "rare" || len(p.Amounts) != 2 || p.SuggestedType != "durable" {
		t.Errorf("optician: kind %q, %d amounts, type %q; want rare, 2, durable", p.Kind, len(p.Amounts), p.SuggestedType)
	}
}

// A payee whose only bill an item already follows has nothing to offer.
func TestBankPayees_SkipsFollowedBill(t *testing.T) {
	db := testDB(t)
	userID, accountID := testBankAccount(t, db)
	payeeSeries(t, db, userID, accountID, uuid.NullUUID{}, "TEST RENT", [2]float64{61, 1850}, [2]float64{31, 1850}, [2]float64{1, 1850})
	itemID := uuid.New()
	if _, err := db.Exec(`INSERT INTO tracked_items (id, user_id, name, type) VALUES ($1,$2,'Rent','obligation')`, itemID, userID); err != nil {
		t.Fatalf("creating item: %v", err)
	}
	if _, err := db.Exec(
		`INSERT INTO item_rules (item_id, user_id, kind, series_id) SELECT $1, $2, 'series', id FROM payment_series WHERE user_id=$2`,
		itemID, userID,
	); err != nil {
		t.Fatalf("following the bill: %v", err)
	}

	payees, err := payments.BankPayees(db, userID, time.Now().UTC().Truncate(24*time.Hour))
	if err != nil {
		t.Fatalf("BankPayees: %v", err)
	}
	if len(payees) != 0 {
		t.Errorf("got %d payees, want none", len(payees))
	}
}
