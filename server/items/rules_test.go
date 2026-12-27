package items_test

import (
	"database/sql"
	"testing"

	"github.com/devnyxie/relorum/items"
	"github.com/google/uuid"
)

// charge adds one more charge to a series, daysAgo, at amount.
func (f *bankFixture) charge(seriesID uuid.UUID, amount float64, daysAgo int) uuid.UUID {
	f.t.Helper()
	txID := uuid.New()
	if _, err := f.db.Exec(
		`INSERT INTO transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, series_id, created_at)
		 VALUES ($1,$2,$3,$4,$5,'PLN','DBIT','Test Shop',$6,now())`,
		txID, f.accountID, "ext-"+txID.String(), f.today.AddDate(0, 0, -daysAgo), amount, seriesID,
	); err != nil {
		f.t.Fatalf("creating transaction: %v", err)
	}
	return txID
}

func (f *bankFixture) apply() {
	f.t.Helper()
	if err := items.ApplyRules(f.db, f.userID); err != nil {
		f.t.Fatalf("ApplyRules: %v", err)
	}
}

func (f *bankFixture) answer(itemID, txID uuid.UUID, yes bool) {
	f.t.Helper()
	if err := items.AnswerCharge(f.db, f.userID, itemID, txID, yes); err != nil {
		f.t.Fatalf("AnswerCharge: %v", err)
	}
}

// A bill linked by picking its charges follows its payee: the next charge
// arrives on its own, even one the bank filed under another series.
func TestPickedBill_FollowsItsPayee(t *testing.T) {
	f := newBankFixture(t)
	play := f.merchant("Test Play")
	card, picked := f.series(valid(play), 30, nil, 60, 30)
	item := f.item("subscription", items.BankSource{TransactionIDs: picked})
	if len(item.Rules) != 1 {
		t.Fatalf("rules = %+v, want the payee followed", item.Rules)
	}

	f.charge(card, 30, 0)
	f.series(valid(play), 30, nil, 2)
	f.apply()
	if got := charges(f.load(item.ID)); got != 4 {
		t.Errorf("got %d charges, want 4: both picked, the next card one and the BLIK one", got)
	}
}

// Two things from one payee (Google Play) stay apart by amount, and a price
// change asks once; saying yes teaches the new price.
func TestRangedRule_PriceChangeAsksThenLearns(t *testing.T) {
	f := newBankFixture(t)
	google := f.merchant("Test Google Play")
	claudeBill, _ := f.series(valid(google), 99.99, nil, 90, 60)
	telegramBill, _ := f.series(valid(google), 17.99, nil, 50, 20)
	claude := f.item("subscription", items.BankSource{SeriesID: valid(claudeBill)})
	telegram := f.item("subscription", items.BankSource{SeriesID: valid(telegramBill)})

	cheaper := f.charge(claudeBill, 89.99, 30)
	f.apply()
	got := f.load(claude.ID)
	if charges(got) != 2 || len(got.Questions) != 1 || got.Questions[0].TransactionID != cheaper || got.Questions[0].Reason != "amount" {
		t.Fatalf("claude: %d charges, questions %+v; want 2 and one about the 89.99", charges(got), got.Questions)
	}
	if n := len(f.load(telegram.ID).Questions); n != 0 {
		t.Errorf("telegram asks %d questions, want none: 89.99 is nowhere near it", n)
	}

	f.answer(claude.ID, cheaper, true)
	f.charge(claudeBill, 89.99, 0)
	f.apply()
	got = f.load(claude.ID)
	if charges(got) != 4 || len(got.Questions) != 0 {
		t.Errorf("after yes: %d charges, %d questions; want 4 and none", charges(got), len(got.Questions))
	}
	if charges(f.load(telegram.ID)) != 2 {
		t.Error("telegram's charges should stay its own")
	}
}

// Amounts set by hand are exact: "every payment of exactly 30 zł" takes
// 30 and nothing near it, and a 5 zł top-up can be taken by widening it.
func TestUpdateRule_ExactAmounts(t *testing.T) {
	f := newBankFixture(t)
	play := f.merchant("Test Play top-up")
	card, _ := f.series(valid(play), 30, nil, 90, 60, 30)
	item := f.item("subscription", items.BankSource{SeriesID: valid(card)})
	f.charge(card, 29.5, 20)
	f.series(valid(play), 5, nil, 10)
	f.apply()
	if got := charges(f.load(item.ID)); got != 4 {
		t.Fatalf("learned rule: %d charges, want 4 (29.50 is within its slack)", got)
	}

	ruleID := f.load(item.ID).Rules[0].ID
	thirty, five := 30.0, 5.0
	if err := items.UpdateRule(f.db, f.userID, item.ID, ruleID, items.RuleEdit{AmountMin: &thirty, AmountMax: &thirty}); err != nil {
		t.Fatalf("UpdateRule: %v", err)
	}
	f.charge(card, 29.5, 0)
	f.charge(card, 30, 0)
	f.apply()
	got := f.load(item.ID)
	if charges(got) != 5 || got.Rules[0].Learned {
		t.Fatalf("exact 30: %d charges, learned %v; want the new 30 only and learned off", charges(got), got.Rules[0].Learned)
	}

	if err := items.UpdateRule(f.db, f.userID, item.ID, ruleID, items.RuleEdit{AmountMin: &five, AmountMax: &thirty}); err != nil {
		t.Fatalf("UpdateRule: %v", err)
	}
	if got := charges(f.load(item.ID)); got != 7 {
		t.Errorf("5-30: %d charges, want the 5 and the second 29.50 too", got)
	}
	if err := items.UpdateRule(f.db, f.userID, item.ID, ruleID, items.RuleEdit{AmountMin: &thirty, AmountMax: &five}); err != items.ErrBadAmounts {
		t.Errorf("reversed amounts: err = %v, want ErrBadAmounts", err)
	}
}

// A processor's other bills ask on the item until told to stop.
func TestRangedRule_StopAskingOutside(t *testing.T) {
	f := newBankFixture(t)
	autopay := f.merchant("Test Autopay")
	rent, _ := f.series(valid(autopay), 3454.99, nil, 60, 30)
	item := f.item("obligation", items.BankSource{SeriesID: valid(rent)})
	f.series(valid(autopay), 126, nil, 10)
	f.series(valid(autopay), 2000, nil, 10)

	got := f.load(item.ID)
	if len(got.Questions) != 1 || got.Questions[0].Amount != 2000 {
		t.Fatalf("questions = %+v, want only the 2000 asked about (126 is plainly something else)", got.Questions)
	}
	no := false
	if err := items.UpdateRule(f.db, f.userID, item.ID, got.Rules[0].ID, items.RuleEdit{AskOutside: &no}); err != nil {
		t.Fatalf("UpdateRule: %v", err)
	}
	if n := len(f.load(item.ID).Questions); n != 0 {
		t.Errorf("%d questions after stop, want none", n)
	}
}

// A bill with no usual amount (media through PayPro) brings the charges it
// was chosen by and checks each new one; after three yeses in a row it
// links on its own, but a charge far off still asks.
func TestCheckedPayee_SettlesAfterYeses(t *testing.T) {
	f := newBankFixture(t)
	paypro, _ := f.series(uuid.NullUUID{}, 61, nil, 70)
	f.charge(paypro, 120, 40)
	item := f.item("obligation", items.BankSource{SeriesID: valid(paypro)})
	got := f.load(item.ID)
	if len(got.Rules) != 1 || !got.Rules[0].CheckEach {
		t.Fatalf("rules = %+v, want one checking each charge", got.Rules)
	}
	if charges(got) != 2 || len(got.Questions) != 0 {
		t.Fatalf("%d charges, questions %+v; want the 2 it was chosen by and nothing to ask", charges(got), got.Questions)
	}

	for _, amount := range []float64{55, 57, 59} {
		tx := f.charge(paypro, amount, 5)
		f.apply()
		if q := f.load(item.ID).Questions; len(q) != 1 || q[0].Reason != "check" {
			t.Fatalf("questions = %+v, want the %v asked", q, amount)
		}
		f.answer(item.ID, tx, true)
	}
	if !f.load(item.ID).Rules[0].Settled {
		t.Fatal("three yeses should settle the payee")
	}

	f.charge(paypro, 60, 1)
	far := f.charge(paypro, 600, 1)
	f.apply()
	got = f.load(item.ID)
	if charges(got) != 6 || len(got.Questions) != 1 || got.Questions[0].TransactionID != far || got.Questions[0].Reason != "unusual" {
		t.Errorf("%d charges, questions %+v; want the 60 linked and the 600 asked", charges(got), got.Questions)
	}
}

// No keeps a charge off for good and starts the count again.
func TestCheckedPayee_NoResetsTheCount(t *testing.T) {
	f := newBankFixture(t)
	paypro, _ := f.series(uuid.NullUUID{}, 61, nil, 60)
	f.charge(paypro, 139, 50)
	item := f.item("obligation", items.BankSource{SeriesID: valid(paypro)})
	yes := f.charge(paypro, 70, 10)
	no := f.charge(paypro, 80, 5)
	f.answer(item.ID, yes, true)
	f.answer(item.ID, no, false)

	var confirmed int
	if err := f.db.QueryRow(`SELECT confirmed FROM item_rules WHERE item_id=$1`, item.ID).Scan(&confirmed); err != nil {
		t.Fatal(err)
	}
	if n := len(f.load(item.ID).Questions); confirmed != 0 || n != 0 {
		t.Errorf("confirmed = %d, %d questions after a no; want 0 and the no not asked again", confirmed, n)
	}
}

// A payment logged by hand without a price, a few days off the bank's date,
// is the bank charge when it arrives - not a second payment.
func TestHandLog_MergesWithNearbyCharge(t *testing.T) {
	f := newBankFixture(t)
	spotify := f.merchant("Test Spotify")
	bill, _ := f.series(valid(spotify), 26.99, nil, 60, 30)
	item := f.item("subscription", items.BankSource{SeriesID: valid(bill)})
	if _, err := f.db.Exec(
		`INSERT INTO item_events (id, item_id, occurred_at, kind) VALUES (gen_random_uuid(), $1, $2, 'renewal')`,
		item.ID, f.today,
	); err != nil {
		t.Fatal(err)
	}

	f.charge(bill, 26.99, 3)
	f.apply()
	got := f.load(item.ID)
	if len(got.History) != 3 || charges(got) != 3 {
		t.Errorf("history %d entries, %d from the bank; want 3 and 3", len(got.History), charges(got))
	}
}

// Deleting the item puts the bill back among suggestions.
func TestDelete_ReleasesTrackedSeries(t *testing.T) {
	f := newBankFixture(t)
	interval := 30.0
	bill, _ := f.series(uuid.NullUUID{}, 40, &interval, 30, 0)
	item := f.item("subscription", items.BankSource{SeriesID: valid(bill)})
	status := func() string {
		var s string
		if err := f.db.QueryRow(`SELECT status FROM payment_series WHERE id=$1`, bill).Scan(&s); err != nil {
			t.Fatal(err)
		}
		return s
	}
	if s := status(); s != "tracked" {
		t.Fatalf("status = %q while followed, want tracked", s)
	}
	if err := items.Delete(f.db, f.userID, item.ID); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	if s := status(); s != "open" {
		t.Errorf("status = %q after delete, want open", s)
	}
}

// Linking with a set amount takes only that: "Play, exactly 30 zł" from a
// payee that also charged 5 zł.
func TestAddRule_SetAmounts(t *testing.T) {
	f := newBankFixture(t)
	play := f.merchant("Test Play")
	card, _ := f.series(valid(play), 30, nil, 60, 30)
	f.series(valid(play), 5, nil, 10)
	price, err := items.CadenceCreate(f.db, f.userID, "obligation", "Play", "PLN", sql.NullString{}, nil, 30, f.today, "auto")
	if err != nil {
		t.Fatal(err)
	}
	thirty := 30.0
	if err := items.AddRule(f.db, f.userID, price, items.BankSource{SeriesID: valid(card), AmountMin: &thirty, AmountMax: &thirty}, f.today); err != nil {
		t.Fatalf("AddRule: %v", err)
	}
	got := f.load(price)
	if charges(got) != 2 || got.Rules[0].Learned {
		t.Errorf("%d charges, learned %v; want the two 30s and amounts kept as set", charges(got), got.Rules[0].Learned)
	}
}

// A subscription started from its first charge picks up the next ones; a
// thing bought once doesn't follow the shop it came from.
func TestCreateFromOneCharge_FollowsOnlyWhatRenews(t *testing.T) {
	f := newBankFixture(t)
	for itemType, want := range map[string]int{"subscription": 2, "obligation": 2, "durable": 1} {
		seriesID, first := f.series(valid(f.merchant("Test "+itemType)), 45.99, nil, 30)
		item := f.item(itemType, items.BankSource{TransactionIDs: first})
		f.charge(seriesID, 45.99, 0)
		f.apply()
		if got := charges(f.load(item.ID)); got != want {
			t.Errorf("%s: got %d charges, want %d", itemType, got, want)
		}
	}
}

// Yearly chosen for a payee with older charges stays yearly: measuring the
// rhythm is only for an interval nobody chose.
func TestChosenInterval_SurvivesCharges(t *testing.T) {
	f := newBankFixture(t)
	source := func() items.BankSource {
		series, _ := f.series(valid(f.merchant("Test Yearly")), 30, nil, 100, 50, 0)
		return items.BankSource{SeriesID: valid(series)}
	}
	create := func(schedule items.Schedule) *items.Item {
		id, err := items.CreateFromBank(f.db, f.userID, "subscription", "Plan", sql.NullString{}, schedule, "auto", source(), f.today)
		if err != nil {
			t.Fatal(err)
		}
		return f.load(id)
	}
	if got := create(items.Schedule{IntervalDays: 365}); got.AvgIntervalDays != 50 || got.IntervalSet {
		t.Errorf("a guess = %d days (set %v), want the measured 50", got.AvgIntervalDays, got.IntervalSet)
	}
	chosen := create(items.Schedule{IntervalDays: 365, IntervalSet: true})
	if chosen.AvgIntervalDays != 365 || !chosen.IntervalSet {
		t.Errorf("chosen = %d days (set %v), want 365 kept", chosen.AvgIntervalDays, chosen.IntervalSet)
	}
	single, _ := f.series(valid(f.merchant("Test Single")), 30, nil, 0)
	id, err := items.CreateFromBank(f.db, f.userID, "subscription", "One", sql.NullString{}, items.Schedule{IntervalDays: 365, IntervalSet: true}, "auto", items.BankSource{SeriesID: valid(single)}, f.today)
	if err != nil {
		t.Fatal(err)
	}
	if got := f.load(id); got.PredictionConfidence != "measured" {
		t.Errorf("confidence = %q, want a chosen interval not called a guess", got.PredictionConfidence)
	}
	if want := f.today.AddDate(0, 0, 365).Format("2006-01-02"); chosen.PredictedNext == nil || *chosen.PredictedNext != want {
		t.Errorf("next = %v, want %s", chosen.PredictedNext, want)
	}
}

// A wrong rhythm on a followed item can be corrected, and stays corrected.
func TestEditedInterval_SticksOnAFollowedItem(t *testing.T) {
	f := newBankFixture(t)
	series, _ := f.series(valid(f.merchant("Test Plan")), 30, nil, 90, 60, 30)
	item := f.item("subscription", items.BankSource{SeriesID: valid(series)})
	edit := func(days int) {
		t.Helper()
		if err := items.CadenceUpdate(f.db, f.userID, item.ID, "Plan", sql.NullString{}, nil, items.CadenceSchedule{IntervalDays: &days}, "auto"); err != nil {
			t.Fatal(err)
		}
	}
	edit(30)
	if f.load(item.ID).IntervalSet {
		t.Error("saving the same interval must not count as choosing it")
	}
	edit(91)
	f.charge(series, 30, 0)
	f.apply()
	if got := f.load(item.ID); got.AvgIntervalDays != 91 || charges(got) != 4 {
		t.Errorf("got %d days and %d charges, want 91 and 4", got.AvgIntervalDays, charges(got))
	}
}
