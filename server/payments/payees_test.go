package payments_test

import (
	"database/sql"
	"errors"
	"testing"
	"time"

	"github.com/devnyxie/relorum/payments"
	"github.com/google/uuid"
)

func payeeMerchant(t *testing.T, db *sql.DB, name string) uuid.NullUUID {
	t.Helper()
	id := uuid.New()
	// A place, not a catalog pattern, so it never counts as catalog drift.
	if _, err := db.Exec(
		`INSERT INTO merchants (id, fsq_place_id, clean_name, default_category) VALUES ($1,$2,$3,'Groceries')`,
		id, "test-"+id.String(), name,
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
func payeeSeries(t *testing.T, db *sql.DB, userID, accountID uuid.UUID, merchant uuid.NullUUID, fingerprint string, charges ...[2]float64) uuid.UUID {
	t.Helper()
	seriesID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO payment_series (id, user_id, fingerprint, direction, currency, amount_mean, first_seen, last_seen, status, merchant_id, account_id)
		 VALUES ($1,$2,$3,'DBIT','PLN',$4,current_date,current_date,'open',$5,$6)`,
		seriesID, userID, fingerprint, charges[0][1], merchant, accountID,
	); err != nil {
		t.Fatalf("creating series: %v", err)
	}
	for _, c := range charges {
		txID := uuid.New()
		if _, err := db.Exec(
			`INSERT INTO transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, clean_merchant_name, category, series_id, created_at)
			 VALUES ($1,$2,$3,$4,$5,'PLN','DBIT','Test',$7,'Groceries',$6,now())`,
			txID, accountID, "ext-"+txID.String(), time.Now().UTC().AddDate(0, 0, -int(c[0])).Format("2006-01-02"), c[1], seriesID, fingerprint,
		); err != nil {
			t.Fatalf("creating transaction: %v", err)
		}
	}
	return seriesID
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
	if _, err := db.Exec(`INSERT INTO tracked_items (id, user_id, name, type, currency) VALUES ($1,$2,'Rent','obligation','PLN')`, itemID, userID); err != nil {
		t.Fatalf("creating item: %v", err)
	}
	var rent uuid.UUID
	if err := db.QueryRow(`SELECT id FROM payment_series WHERE user_id=$1`, userID).Scan(&rent); err != nil {
		t.Fatal(err)
	}
	followBill(t, db, itemID, userID, rent)

	payees, err := payments.BankPayees(db, userID, time.Now().UTC().Truncate(24*time.Hour))
	if err != nil {
		t.Fatalf("BankPayees: %v", err)
	}
	if len(payees) != 0 {
		t.Errorf("got %d payees, want none", len(payees))
	}
}

// "Track as item" opens on the series itself: a bill seen twice, an
// autopay that wobbles by a few grosze, and a shop's two-charge bill the
// payee list leaves out all come back as that bill.
func TestBankBillPick_OpensOnTheSeries(t *testing.T) {
	db := testDB(t)
	userID, accountID := testBankAccount(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)

	netflix := payeeSeries(t, db, userID, accountID, payeeMerchant(t, db, "Test Netflix"), "TEST NETFLIX", [2]float64{31, 55}, [2]float64{1, 55})
	autopay := payeeSeries(t, db, userID, accountID, uuid.NullUUID{}, "TEST AUTOPAY", [2]float64{26, 138.48}, [2]float64{1, 138.09})
	shop := payeeMerchant(t, db, "Test Shop")
	payeeSeries(t, db, userID, accountID, shop, "TEST SHOP", [2]float64{40, 25.99}, [2]float64{20, 61.20})
	shopBill := payeeSeries(t, db, userID, accountID, shop, "TEST SHOP", [2]float64{35, 19.99}, [2]float64{5, 19.99})

	for name, id := range map[string]uuid.UUID{"netflix": netflix, "autopay": autopay, "shop bill": shopBill} {
		pick, err := payments.BankBillPick(db, userID, id, today)
		if err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		if pick.Bill.SeriesID != id || len(pick.Bill.Charges) != 2 {
			t.Errorf("%s: got bill %v with %d charges, want its own with 2", name, pick.Bill.SeriesID, len(pick.Bill.Charges))
		}
	}
}

func TestBankBillPick_RefusesWhatCantBeTracked(t *testing.T) {
	db := testDB(t)
	userID, accountID := testBankAccount(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)

	optician := payeeSeries(t, db, userID, accountID, uuid.NullUUID{}, "TEST OPTYK", [2]float64{51, 600}, [2]float64{48, 524.07})
	if _, err := payments.BankBillPick(db, userID, optician, today); !errors.Is(err, payments.ErrNotABill) {
		t.Errorf("optician: got %v, want ErrNotABill", err)
	}

	rent := payeeSeries(t, db, userID, accountID, uuid.NullUUID{}, "TEST RENT", [2]float64{61, 1850}, [2]float64{31, 1850}, [2]float64{1, 1850})
	itemID := uuid.New()
	if _, err := db.Exec(`INSERT INTO tracked_items (id, user_id, name, type, currency) VALUES ($1,$2,'Rent','obligation','PLN')`, itemID, userID); err != nil {
		t.Fatalf("creating item: %v", err)
	}
	followBill(t, db, itemID, userID, rent)
	if _, err := payments.BankBillPick(db, userID, rent, today); !errors.Is(err, payments.ErrBillTracked) {
		t.Errorf("rent: got %v, want ErrBillTracked", err)
	}

	otherUser, _ := testBankAccount(t, db)
	if _, err := payments.BankBillPick(db, otherUser, rent, today); !errors.Is(err, payments.ErrSeriesNotFound) {
		t.Errorf("someone else's series: got %v, want ErrSeriesNotFound", err)
	}
}

// The feed only offers what "Track as item" can open: pharmacy trips at
// varying prices aren't suggested, and a dismissed bill stays out.
func TestSuggestions_AreTrackableBills(t *testing.T) {
	db := testDB(t)
	userID, accountID := testBankAccount(t, db)
	today := time.Now().UTC().Truncate(24 * time.Hour)

	bill := payeeSeries(t, db, userID, accountID, uuid.NullUUID{}, "TEST AUTOPAY", [2]float64{26, 138.48}, [2]float64{1, 138.09})
	payeeSeries(t, db, userID, accountID, uuid.NullUUID{}, "TEST APTEKA", [2]float64{29, 54.77}, [2]float64{15, 61.20}, [2]float64{1, 58.10})
	dismissed := payeeSeries(t, db, userID, accountID, uuid.NullUUID{}, "TEST GYM", [2]float64{61, 99}, [2]float64{31, 99}, [2]float64{1, 99})
	if _, err := db.Exec(`UPDATE payment_series SET status='dismissed' WHERE id=$1`, dismissed); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`UPDATE transactions SET category='Uncategorized' WHERE account_id=$1`, accountID); err != nil {
		t.Fatal(err)
	}

	ids, err := payments.Suggestions(db, userID)
	if err != nil {
		t.Fatalf("Suggestions: %v", err)
	}
	if len(ids) != 1 || ids[0] != bill {
		t.Fatalf("suggestions = %v, want only the autopay bill %v", ids, bill)
	}
	for _, id := range ids {
		if _, err := payments.BankBillPick(db, userID, id, today); err != nil {
			t.Errorf("suggested %v can't be tracked: %v", id, err)
		}
	}
}

// A top-up shop whose every charge an item already holds still opens onto
// those charges, under that item's name, instead of an empty list.
func TestBankPayees_ChargesItemsHoldStayListed(t *testing.T) {
	db := testDB(t)
	userID, accountID := testBankAccount(t, db)
	shop := payeeMerchant(t, db, "Test Play")
	seriesID := payeeSeries(t, db, userID, accountID, shop, "TEST PLAY",
		[2]float64{200, 30}, [2]float64{150, 30}, [2]float64{90, 30}, [2]float64{75, 30}, [2]float64{30, 30}, [2]float64{12, 30}, [2]float64{3, 49.99})

	itemID := uuid.New()
	if _, err := db.Exec(`INSERT INTO tracked_items (id, user_id, name, type, currency) VALUES ($1,$2,'Play top-up','subscription','PLN')`, itemID, userID); err != nil {
		t.Fatalf("creating item: %v", err)
	}
	if _, err := db.Exec(
		`INSERT INTO item_events (id, item_id, occurred_at, kind, price, currency, transaction_id)
		 SELECT gen_random_uuid(), $1, t.booking_date, 'renewal', abs(t.amount), t.currency, t.id
		 FROM transactions t WHERE t.series_id=$2 AND abs(t.amount) = 30`,
		itemID, seriesID,
	); err != nil {
		t.Fatalf("assigning charges: %v", err)
	}

	payees, err := payments.BankPayees(db, userID, time.Now().UTC().Truncate(24*time.Hour))
	if err != nil {
		t.Fatalf("BankPayees: %v", err)
	}
	var play *payments.Payee
	for i := range payees {
		if payees[i].Name == "Test Play" {
			play = &payees[i]
		}
	}
	if play == nil {
		t.Fatal("Test Play missing from payees")
	}
	if len(play.Amounts) != 2 {
		t.Fatalf("amounts = %+v, want the free 49.99 then the six 30s on the item", play.Amounts)
	}
	free, held := play.Amounts[0], play.Amounts[1]
	if free.Item != nil || free.Amount != 49.99 {
		t.Errorf("first amount = %v on %v, want 49.99 free", free.Amount, free.Item)
	}
	if held.Item == nil || held.Item.ID != itemID || held.Item.Name != "Play top-up" || held.Amount != 30 || len(held.Charges) != 6 {
		t.Errorf("second amount = %v ×%d on %+v, want 30 ×6 on Play top-up", held.Amount, len(held.Charges), held.Item)
	}
}

// A steady bill whose charges were all put on an item by hand says so,
// so following it reads as following it on that item.
func TestBankPayees_BillChargesOnAnItem(t *testing.T) {
	db := testDB(t)
	userID, accountID := testBankAccount(t, db)
	shop := payeeMerchant(t, db, "Test Play Monthly")
	seriesID := payeeSeries(t, db, userID, accountID, shop, "TEST PLAY M", [2]float64{120, 30}, [2]float64{90, 30}, [2]float64{60, 30}, [2]float64{30, 30})
	payeeSeries(t, db, userID, accountID, shop, "TEST PLAY X", [2]float64{80, 12.5}, [2]float64{45, 71}, [2]float64{8, 19.9})
	itemID := uuid.New()
	if _, err := db.Exec(`INSERT INTO tracked_items (id, user_id, name, type, currency) VALUES ($1,$2,'Play top-up','subscription','PLN')`, itemID, userID); err != nil {
		t.Fatalf("creating item: %v", err)
	}
	if _, err := db.Exec(
		`INSERT INTO item_events (id, item_id, occurred_at, kind, price, currency, transaction_id)
		 SELECT gen_random_uuid(), $1, t.booking_date, 'renewal', abs(t.amount), t.currency, t.id FROM transactions t WHERE t.series_id=$2`,
		itemID, seriesID,
	); err != nil {
		t.Fatalf("assigning charges: %v", err)
	}
	payees, err := payments.BankPayees(db, userID, time.Now().UTC().Truncate(24*time.Hour))
	if err != nil {
		t.Fatalf("BankPayees: %v", err)
	}
	for _, p := range payees {
		if p.Name != "Test Play Monthly" {
			continue
		}
		if len(p.Bills) != 1 || p.Bills[0].Item != nil || p.Bills[0].ChargesOn == nil || p.Bills[0].ChargesOn.ID != itemID {
			t.Fatalf("bills = %+v, want the 30 free to follow, its charges on Play top-up", p.Bills)
		}
		return
	}
	t.Fatal("Test Play Monthly missing from payees")
}

// A bill an item follows stays on its payee, under the item, after the
// free bills.
func TestBankPayees_FollowedBillsStayListed(t *testing.T) {
	db := testDB(t)
	userID, accountID := testBankAccount(t, db)
	shop := payeeMerchant(t, db, "Test Play Bills")
	followed := payeeSeries(t, db, userID, accountID, shop, "TEST PLAY 30", [2]float64{120, 30}, [2]float64{90, 30}, [2]float64{60, 30}, [2]float64{30, 30})
	payeeSeries(t, db, userID, accountID, shop, "TEST PLAY 55", [2]float64{100, 55}, [2]float64{70, 55}, [2]float64{40, 55}, [2]float64{10, 55})

	itemID := uuid.New()
	if _, err := db.Exec(`INSERT INTO tracked_items (id, user_id, name, type, currency) VALUES ($1,$2,'Play top-up','subscription','PLN')`, itemID, userID); err != nil {
		t.Fatalf("creating item: %v", err)
	}
	followBill(t, db, itemID, userID, followed)

	payees, err := payments.BankPayees(db, userID, time.Now().UTC().Truncate(24*time.Hour))
	if err != nil {
		t.Fatalf("BankPayees: %v", err)
	}
	for _, p := range payees {
		if p.Name != "Test Play Bills" {
			continue
		}
		if len(p.Bills) != 2 || p.Bills[0].Item != nil || p.Bills[0].Amount != 55 || p.Bills[1].Item == nil || p.Bills[1].Item.ID != itemID {
			t.Fatalf("bills = %+v, want the free 55 then the 30 on Play top-up", p.Bills)
		}
		return
	}
	t.Fatal("Test Play Bills missing from payees")
}

// followBill makes the item follow a bill's payee at its amount, as
// following it from the app does.
func followBill(t *testing.T, db *sql.DB, itemID, userID, seriesID uuid.UUID) {
	t.Helper()
	if _, err := db.Exec(
		`INSERT INTO item_rules (item_id, user_id, merchant_id, payee_fingerprint, account_id, amount_min, amount_max)
		 SELECT $1, $2, ps.merchant_id, CASE WHEN ps.merchant_id IS NULL THEN ps.fingerprint END, ps.account_id,
		        round(ps.amount_mean * 0.95, 2), round(ps.amount_mean * 1.05, 2)
		 FROM payment_series ps WHERE ps.id = $3`,
		itemID, userID, seriesID,
	); err != nil {
		t.Fatalf("following the bill: %v", err)
	}
}

// A subscription charged once, days ago, comes before shops visited longer
// ago, and is offered at its price under the name the user gave it.
func TestBankPayees_LatestFirstWithEveryFreePrice(t *testing.T) {
	db := testDB(t)
	userID, accountID := testBankAccount(t, db)
	shop := payeeMerchant(t, db, "Test Biedronka")
	payeeSeries(t, db, userID, accountID, shop, "TEST BIEDRONKA", [2]float64{40, 260}, [2]float64{25, 250}, [2]float64{10, 255})
	payeeSeries(t, db, userID, accountID, uuid.NullUUID{}, "TEST RENT", [2]float64{65, 1850}, [2]float64{35, 1850}, [2]float64{5, 1850})
	processor := payeeMerchant(t, db, "Test PPRO")
	premium := payeeSeries(t, db, userID, accountID, processor, "TEST PPRO", [2]float64{2, 45.99})
	held := payeeSeries(t, db, userID, accountID, processor, "TEST PPRO", [2]float64{30, 12})
	if _, err := db.Exec(`UPDATE transactions SET clean_merchant_name='Telegram Premium', category='Subscriptions' WHERE series_id=$1`, premium); err != nil {
		t.Fatal(err)
	}
	itemID := uuid.New()
	if _, err := db.Exec(`INSERT INTO tracked_items (id, user_id, name, type, currency) VALUES ($1,$2,'Other','subscription','PLN')`, itemID, userID); err != nil {
		t.Fatal(err)
	}
	followBill(t, db, itemID, userID, held)

	payees, err := payments.BankPayees(db, userID, time.Now().UTC().Truncate(24*time.Hour))
	if err != nil {
		t.Fatalf("BankPayees: %v", err)
	}
	var names []string
	for _, p := range payees {
		names = append(names, p.Name)
	}
	if len(names) != 3 || names[0] != "Test PPRO" || names[1] != "TEST RENT" || names[2] != "Test Biedronka" {
		t.Fatalf("payees = %v, want the latest paid first", names)
	}
	ppro := payees[0]
	if len(ppro.Payments) != 1 {
		t.Fatalf("payments = %+v, want only the price no item follows", ppro.Payments)
	}
	if p := ppro.Payments[0]; p.SeriesID != premium || p.Name != "Telegram Premium" || p.Amount != 45.99 || p.AvgIntervalDays != nil {
		t.Errorf("payment = %+v, want Telegram Premium at 45.99 with no rhythm yet", p)
	}
	if ppro.SuggestedType != "subscription" {
		t.Errorf("suggested type = %q, want subscription", ppro.SuggestedType)
	}
	if gap := payees[1].Payments[0].AvgIntervalDays; gap == nil || *gap != 30 {
		t.Errorf("rent rhythm = %v, want 30 days", gap)
	}
}

// Only what an item can really follow is offered, and it says when the
// price varies too much to follow by amount.
func TestBankPayees_OffersOnlyWhatCanBeFollowed(t *testing.T) {
	db := testDB(t)
	userID, accountID := testBankAccount(t, db)
	shop := payeeMerchant(t, db, "Test Play")
	held := payeeSeries(t, db, userID, accountID, shop, "TEST PLAY", [2]float64{30, 20})
	payeeSeries(t, db, userID, accountID, shop, "TEST PLAY", [2]float64{5, 21.5})
	far := payeeSeries(t, db, userID, accountID, shop, "TEST PLAY", [2]float64{3, 60})
	power := payeeSeries(t, db, userID, accountID, payeeMerchant(t, db, "Test Power"), "TEST POWER", [2]float64{40, 220}, [2]float64{2, 280})
	itemID := uuid.New()
	if _, err := db.Exec(`INSERT INTO tracked_items (id, user_id, name, type, currency) VALUES ($1,$2,'Play','subscription','PLN')`, itemID, userID); err != nil {
		t.Fatal(err)
	}
	followBill(t, db, itemID, userID, held)

	payees, err := payments.BankPayees(db, userID, time.Now().UTC().Truncate(24*time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	byName := map[string]payments.Payee{}
	for _, p := range payees {
		byName[p.Name] = p
	}
	play := byName["Test Play"]
	if len(play.Payments) != 1 || play.Payments[0].SeriesID != far || play.Payments[0].ChecksEach || len(play.Followed) != 1 || play.Followed[0].Item.Name != "Play" {
		t.Errorf("play = %+v, want only the 60 payment and no way to take all", play)
	}
	if p := byName["Test Power"]; len(p.Payments) != 1 || p.Payments[0].SeriesID != power || !p.Payments[0].ChecksEach || len(p.Followed) != 0 {
		t.Errorf("power = %+v, want one varying payment that can be taken whole", p)
	}
}

// A bill too close to a followed one stays listed, naming the item in the way.
func TestBankPayees_BlockedBillSaysWhy(t *testing.T) {
	db := testDB(t)
	userID, accountID := testBankAccount(t, db)
	held := payeeSeries(t, db, userID, accountID, uuid.NullUUID{}, "TEST CLASH", [2]float64{61, 20}, [2]float64{31, 20}, [2]float64{1, 20})
	near := payeeSeries(t, db, userID, accountID, uuid.NullUUID{}, "TEST CLASH", [2]float64{62, 21.5}, [2]float64{32, 21.5}, [2]float64{2, 21.5})
	itemID := uuid.New()
	if _, err := db.Exec(`INSERT INTO tracked_items (id, user_id, name, type, currency) VALUES ($1,$2,'First','subscription','PLN')`, itemID, userID); err != nil {
		t.Fatal(err)
	}
	followBill(t, db, itemID, userID, held)
	today := time.Now().UTC().Truncate(24 * time.Hour)
	payees, err := payments.BankPayees(db, userID, today)
	if err != nil {
		t.Fatal(err)
	}
	if len(payees) != 1 || len(payees[0].Bills) != 2 || len(payees[0].Payments) != 0 {
		t.Fatalf("payees = %+v, want the payee with both bills and nothing to start from", payees)
	}
	for _, b := range payees[0].Bills {
		if b.SeriesID == near && (b.Item != nil || b.BlockedBy == nil || b.BlockedBy.Name != "First") {
			t.Errorf("near bill = %+v, want it blocked by First", b)
		}
	}
	if _, err := payments.BankBillPick(db, userID, near, today); !errors.Is(err, payments.ErrBillTracked) {
		t.Errorf("err = %v, want ErrBillTracked", err)
	}
}
