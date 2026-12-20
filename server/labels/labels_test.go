package labels_test

import (
	"database/sql"
	"testing"
	"time"

	"github.com/devnyxie/relorum/internal/testdb"
	"github.com/devnyxie/relorum/labels"
	"github.com/google/uuid"
)

type fixture struct {
	t         *testing.T
	db        *sql.DB
	userID    uuid.UUID
	accountID uuid.UUID
}

func newFixture(t *testing.T) *fixture {
	t.Helper()
	db := testdb.Open(t)
	f := &fixture{t: t, db: db, userID: uuid.New(), accountID: uuid.New()}
	connID := uuid.New()
	for _, q := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users (id, email, first_name, last_name, primary_currency) VALUES ($1,$2,'Labels','Test','PLN')`,
			[]any{f.userID, "labels-" + f.userID.String() + "@example.invalid"}},
		{`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, created_at) VALUES ($1,$2,'Test Bank','PL','sess',now())`,
			[]any{connID, f.userID}},
		{`INSERT INTO accounts (kind, color, id, connection_id, user_id, account_uid, currency, created_at) VALUES ('bank','blue',$1,$2,$3,$4,'PLN',now())`,
			[]any{f.accountID, connID, f.userID, "acct-" + f.accountID.String()}},
	} {
		if _, err := db.Exec(q.sql, q.args...); err != nil {
			t.Fatalf("fixture: %v", err)
		}
	}
	t.Cleanup(func() { db.Exec(`DELETE FROM users WHERE id=$1`, f.userID) })
	return f
}

// series is one amount band of a payee, with a payment for each amount,
// a month apart, newest last.
func (f *fixture) series(fingerprint, direction string, amounts ...float64) []uuid.UUID {
	f.t.Helper()
	seriesID := uuid.New()
	var sum, sq float64
	for _, a := range amounts {
		sum += a
	}
	mean := sum / float64(len(amounts))
	for _, a := range amounts {
		sq += (a - mean) * (a - mean)
	}
	if _, err := f.db.Exec(
		`INSERT INTO payment_series (id, user_id, fingerprint, direction, currency, amount_mean, amount_stddev, occurrence_count, avg_interval_days, first_seen, last_seen, status, account_id)
		 VALUES ($1,$2,$3,$4,'PLN',$5,sqrt($6::float8 / $7),$7,CASE WHEN $7 > 1 THEN 30 END,current_date,current_date,'open',$8)`,
		seriesID, f.userID, fingerprint, direction, mean, sq, len(amounts), f.accountID,
	); err != nil {
		f.t.Fatalf("creating series: %v", err)
	}
	var ids []uuid.UUID
	for i, a := range amounts {
		id := uuid.New()
		date := time.Now().UTC().AddDate(0, i-len(amounts), 0).Format(time.DateOnly)
		if _, err := f.db.Exec(
			`INSERT INTO transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, category, auto_category, fingerprint, series_id, created_at)
			 VALUES ($1,$2,$3,$4,$5,'PLN',$6,$7,'Other','Other',$7,$8,now())`,
			id, f.accountID, "ext-"+id.String(), date, a, direction, fingerprint, seriesID,
		); err != nil {
			f.t.Fatalf("creating transaction: %v", err)
		}
		ids = append(ids, id)
	}
	return ids
}

type row struct {
	category, title, categorySource, titleSource string
	rule                                         uuid.NullUUID
}

func (f *fixture) row(id uuid.UUID) row {
	f.t.Helper()
	var r row
	var title sql.NullString
	if err := f.db.QueryRow(
		`SELECT COALESCE(category, ''), clean_merchant_name, category_source, title_source, label_rule_id FROM transactions WHERE id=$1`, id,
	).Scan(&r.category, &title, &r.categorySource, &r.titleSource, &r.rule); err != nil {
		f.t.Fatalf("reading transaction: %v", err)
	}
	r.title = title.String
	return r
}

func ptr(s string) *string { return &s }

// Google Play charges for two subscriptions: renaming one is about its
// price, so that's the default; the whole payee is offered too.
func TestFindSimilar_SteadyPriceDefaultsToIt(t *testing.T) {
	f := newFixture(t)
	pro := f.series("GOOGLE PLAY", "DBIT", 89.99, 89.99, 89.99)
	f.series("GOOGLE PLAY", "DBIT", 19.99, 19.99)

	s, err := labels.FindSimilar(f.db, f.userID, pro[2])
	if err != nil {
		t.Fatalf("FindSimilar: %v", err)
	}
	if len(s.Options) != 2 || s.Options[0].Match != labels.MatchAmount || s.Options[0].Count != 2 ||
		s.Options[1].Match != labels.MatchPayee || s.Options[1].Count != 4 {
		t.Fatalf("options = %+v, want 2 at this price and 4 from the payee", s.Options)
	}
	if s.Default != labels.MatchAmount {
		t.Errorf("default = %q, want the price", s.Default)
	}
	if s.Options[0].Low != 89.99 || s.Options[0].High != 89.99 || s.Options[0].Currency != "PLN" {
		t.Errorf("price option spans %v-%v %s", s.Options[0].Low, s.Options[0].High, s.Options[0].Currency)
	}
}

// A shop's prices vary: the whole payee is the default, and a price the
// whole payee matches anyway isn't offered.
func TestFindSimilar_ShopAndSinglePrice(t *testing.T) {
	f := newFixture(t)
	shop := f.series("ZABKA", "DBIT", 12.50, 31.00, 8.20)
	f.series("ZABKA", "DBIT", 12.60)
	s, err := labels.FindSimilar(f.db, f.userID, shop[0])
	if err != nil {
		t.Fatalf("FindSimilar: %v", err)
	}
	if s.Default != labels.MatchPayee {
		t.Errorf("shop default = %q, want the payee", s.Default)
	}

	bill := f.series("NETFLIX", "DBIT", 49, 49, 49)
	s, err = labels.FindSimilar(f.db, f.userID, bill[0])
	if err != nil {
		t.Fatalf("FindSimilar: %v", err)
	}
	if len(s.Options) != 1 || s.Options[0].Match != labels.MatchPayee || s.Default != labels.MatchPayee {
		t.Errorf("options = %+v default %q, want only the payee", s.Options, s.Default)
	}

	refund := f.series("NETFLIX", "CRDT", 49)
	s, err = labels.FindSimilar(f.db, f.userID, refund[0])
	if err != nil {
		t.Fatalf("FindSimilar: %v", err)
	}
	if len(s.Options) != 0 {
		t.Errorf("a refund matched %+v, want nothing: money in and out never mix", s.Options)
	}
}

// The rows the user unticks keep their label and stay out of the rule, and
// so do hand-labelled ones, unless the user ticks them one by one.
func TestRelabel_LeftOutRowsArePinned(t *testing.T) {
	f := newFixture(t)
	ids := f.series("NETFLIX", "DBIT", 49, 49, 49, 49, 49)
	for _, id := range ids[3:] {
		if _, err := labels.Relabel(f.db, f.userID, id, labels.Edit{Title: ptr("Family plan")}, labels.Scope{Match: labels.MatchOne}); err != nil {
			t.Fatalf("Relabel one: %v", err)
		}
	}
	s, err := labels.FindSimilar(f.db, f.userID, ids[2])
	if err != nil || len(s.Options) != 1 || s.Options[0].Count != 4 || s.Options[0].Hand != 2 {
		t.Fatalf("similar = %+v (%v), want 4 with 2 by hand", s, err)
	}

	res, err := labels.Relabel(f.db, f.userID, ids[2], labels.Edit{Category: ptr("Entertainment"), Title: ptr("Netflix")},
		labels.Scope{Match: labels.MatchPayee, Exclude: []uuid.UUID{ids[0]}, Overwrite: []uuid.UUID{ids[3]}, Future: true})
	if err != nil {
		t.Fatalf("Relabel: %v", err)
	}
	if res.Updated != 3 || res.BatchID == nil {
		t.Fatalf("result = %+v, want 3 updated and a batch", res)
	}
	if r := f.row(ids[4]); r.title != "Family plan" || r.category != "Other" || r.categorySource != "manual" {
		t.Errorf("unticked hand-labelled row = %+v, want it kept, by hand", r)
	}
	for _, id := range ids[1:4] {
		if r := f.row(id); r.title != "Netflix" || r.category != "Entertainment" || r.titleSource != "rule" || !r.rule.Valid {
			t.Errorf("picked row = %+v, want the rule's label", r)
		}
	}
	if r := f.row(ids[0]); r.category != "Other" || r.categorySource != "manual" || r.titleSource != "manual" || r.rule.Valid {
		t.Errorf("excluded row = %+v, want its label kept by hand", r)
	}
	if err := labels.Apply(f.db, f.userID); err != nil {
		t.Fatalf("Apply: %v", err)
	}
	if r := f.row(ids[0]); r.category != "Other" {
		t.Errorf("the rule relabelled an excluded row: %+v", r)
	}
}

// Undo puts every row back and takes away the rule the relabel made; when
// it changed an existing rule, it puts that rule's label back.
func TestUndo(t *testing.T) {
	f := newFixture(t)
	ids := f.series("NETFLIX", "DBIT", 49, 49)
	first, err := labels.Relabel(f.db, f.userID, ids[0], labels.Edit{Category: ptr("Entertainment")}, labels.Scope{Match: labels.MatchPayee, Future: true})
	if err != nil {
		t.Fatal(err)
	}
	second, err := labels.Relabel(f.db, f.userID, ids[0], labels.Edit{Category: ptr("Bills & Subscriptions"), Title: ptr("TV")}, labels.Scope{Match: labels.MatchPayee, Future: true})
	if err != nil {
		t.Fatal(err)
	}

	if err := labels.Undo(f.db, f.userID, *second.BatchID); err != nil {
		t.Fatalf("Undo second: %v", err)
	}
	var category string
	var title sql.NullString
	if err := f.db.QueryRow(`SELECT category, title FROM label_rules WHERE user_id=$1`, f.userID).Scan(&category, &title); err != nil {
		t.Fatalf("reading rule: %v", err)
	}
	if category != "Entertainment" || title.Valid {
		t.Errorf("rule = (%q, %v), want its label before the second edit", category, title)
	}
	if r := f.row(ids[1]); r.category != "Entertainment" || r.title != "" || r.categorySource != "rule" {
		t.Errorf("row after undo = %+v, want the first edit", r)
	}

	if err := labels.Undo(f.db, f.userID, *first.BatchID); err != nil {
		t.Fatalf("Undo first: %v", err)
	}
	var rules int
	if err := f.db.QueryRow(`SELECT count(*) FROM label_rules WHERE user_id=$1`, f.userID).Scan(&rules); err != nil || rules != 0 {
		t.Errorf("rules = %d (%v), want the rule gone", rules, err)
	}
	if r := f.row(ids[1]); r.category != "Other" || r.categorySource != "auto" || r.rule.Valid {
		t.Errorf("row after both undos = %+v, want it as synced", r)
	}
	if err := labels.Undo(f.db, f.userID, *first.BatchID); err != labels.ErrBatchNotFound {
		t.Errorf("second undo of one batch = %v, want ErrBatchNotFound", err)
	}
}

// The most specific rule labels a payment, and nothing relabels what the
// user set by hand.
func TestApply_SpecificRuleWinsAndManualStays(t *testing.T) {
	f := newFixture(t)
	pro := f.series("GOOGLE PLAY", "DBIT", 89.99, 89.99)
	other := f.series("GOOGLE PLAY", "DBIT", 19.99, 19.99)
	if _, err := labels.Relabel(f.db, f.userID, other[0], labels.Edit{Category: ptr("Entertainment")}, labels.Scope{Match: labels.MatchPayee, Future: true}); err != nil {
		t.Fatal(err)
	}
	if _, err := labels.Relabel(f.db, f.userID, pro[0], labels.Edit{Title: ptr("Claude Pro"), Category: ptr("Bills & Subscriptions")}, labels.Scope{Match: labels.MatchAmount, Future: true}); err != nil {
		t.Fatal(err)
	}
	if _, err := labels.Relabel(f.db, f.userID, other[1], labels.Edit{Category: ptr("Dining")}, labels.Scope{Match: labels.MatchOne}); err != nil {
		t.Fatal(err)
	}
	next := f.series("GOOGLE PLAY", "DBIT", 90.50)
	if err := labels.Apply(f.db, f.userID); err != nil {
		t.Fatalf("Apply: %v", err)
	}
	if r := f.row(next[0]); r.title != "Claude Pro" || r.category != "Bills & Subscriptions" {
		t.Errorf("new Claude charge = %+v, want the price rule over the payee's", r)
	}
	if r := f.row(other[0]); r.category != "Entertainment" {
		t.Errorf("other subscription = %+v, want the payee rule", r)
	}
	if r := f.row(other[1]); r.category != "Dining" || r.categorySource != "manual" {
		t.Errorf("hand-edited row = %+v, want it kept", r)
	}
}

// Naming a suggested recurring payment labels it with a rule, as a relabel
// for its price would.
func TestLabelSeries(t *testing.T) {
	f := newFixture(t)
	ids := f.series("GYM", "DBIT", 120, 120)
	var seriesID uuid.UUID
	if err := f.db.QueryRow(`SELECT series_id FROM transactions WHERE id=$1`, ids[0]).Scan(&seriesID); err != nil {
		t.Fatal(err)
	}
	found, err := labels.LabelSeries(f.db, f.userID, seriesID, labels.Edit{Category: ptr("Health"), Title: ptr("Gym")})
	if err != nil || !found {
		t.Fatalf("LabelSeries = %v, %v", found, err)
	}
	for _, id := range ids {
		if r := f.row(id); r.title != "Gym" || r.categorySource != "rule" {
			t.Errorf("row = %+v, want the rule's label", r)
		}
	}
	var status string
	if err := f.db.QueryRow(`SELECT status FROM payment_series WHERE id=$1`, seriesID).Scan(&status); err != nil || status != "categorized" {
		t.Errorf("status = %q (%v), want categorized", status, err)
	}
	if found, err := labels.LabelSeries(f.db, uuid.New(), seriesID, labels.Edit{Category: ptr("Other")}); err != nil || found {
		t.Errorf("someone else's series = %v, %v; want not found", found, err)
	}
}

// Editing a rule relabels what it labels; a half it stops setting goes back
// to the categorizer's.
func TestUpdateRule(t *testing.T) {
	f := newFixture(t)
	ids := f.series("NETFLIX", "DBIT", 49, 49)
	if _, err := labels.Relabel(f.db, f.userID, ids[0], labels.Edit{Category: ptr("Entertainment"), Title: ptr("Netflix")},
		labels.Scope{Match: labels.MatchPayee, Future: true}); err != nil {
		t.Fatal(err)
	}
	rules, err := labels.Rules(f.db, f.userID)
	if err != nil || len(rules) != 1 || rules[0].Payments != 2 || rules[0].Payee != "NETFLIX" || *rules[0].Title != "Netflix" {
		t.Fatalf("rules = %+v (%v), want the one rule on 2 payments", rules, err)
	}

	if err := labels.UpdateRule(f.db, f.userID, rules[0].ID, labels.Edit{Category: ptr("Bills & Subscriptions")}); err != nil {
		t.Fatalf("UpdateRule: %v", err)
	}
	for _, id := range ids {
		if r := f.row(id); r.category != "Bills & Subscriptions" || r.categorySource != "rule" || r.title != "" || r.titleSource != "auto" || !r.rule.Valid {
			t.Errorf("row = %+v, want the new category and the bank's own name", r)
		}
	}
	if err := labels.UpdateRule(f.db, uuid.New(), rules[0].ID, labels.Edit{Category: ptr("Other")}); err != labels.ErrRuleNotFound {
		t.Errorf("someone else's rule = %v, want ErrRuleNotFound", err)
	}
}

// Deleting a rule restores the categorizer's labels, or keeps its own as
// the payments' own.
func TestDeleteRule(t *testing.T) {
	for _, keep := range []bool{true, false} {
		f := newFixture(t)
		ids := f.series("NETFLIX", "DBIT", 49, 49)
		if _, err := labels.Relabel(f.db, f.userID, ids[0], labels.Edit{Category: ptr("Entertainment")}, labels.Scope{Match: labels.MatchPayee, Future: true}); err != nil {
			t.Fatal(err)
		}
		rules, err := labels.Rules(f.db, f.userID)
		if err != nil || len(rules) != 1 {
			t.Fatalf("rules = %+v (%v)", rules, err)
		}
		if err := labels.DeleteRule(f.db, f.userID, rules[0].ID, keep); err != nil {
			t.Fatalf("DeleteRule: %v", err)
		}
		want := row{category: "Entertainment", categorySource: "manual", titleSource: "auto"}
		if !keep {
			want = row{category: "Other", categorySource: "auto", titleSource: "auto"}
		}
		for _, id := range ids {
			if r := f.row(id); r != want {
				t.Errorf("keep=%v: row = %+v, want %+v", keep, r, want)
			}
		}
	}
}

// An entry in an account kept by hand has no payee: it reaches the other
// entries with its name on that account, and never makes a rule.
func TestRelabel_ManualEntriesByName(t *testing.T) {
	f := newFixture(t)
	cash := uuid.New()
	if _, err := f.db.Exec(`INSERT INTO accounts (kind, color, id, user_id, name, currency, created_at) VALUES ('manual','green',$1,$2,'Wallet','PLN',now())`, cash, f.userID); err != nil {
		t.Fatal(err)
	}
	entry := func(name string) uuid.UUID {
		id := uuid.New()
		if _, err := f.db.Exec(
			`INSERT INTO transactions (id, account_id, account_kind, booking_date, amount, currency, credit_debit, counterparty_name, clean_merchant_name, title_source, category_source, created_at)
			 VALUES ($1,$2,'manual',current_date,12,'PLN','DBIT',$3,$3,'manual','auto',now())`, id, cash, name); err != nil {
			t.Fatal(err)
		}
		return id
	}
	edited, same, other := entry("coffe"), entry(" Coffe "), entry("Bakery")

	s, err := labels.FindSimilar(f.db, f.userID, edited)
	if err != nil || !s.ByName || len(s.Options) != 1 || s.Options[0].Count != 1 || s.Options[0].Hand != 0 {
		t.Fatalf("similar = %+v (%v), want the one other entry by name", s, err)
	}
	res, err := labels.Relabel(f.db, f.userID, edited, labels.Edit{Title: ptr("Coffee"), Category: ptr("Dining")},
		labels.Scope{Match: labels.MatchPayee, Future: true})
	if err != nil || res.Updated != 2 {
		t.Fatalf("Relabel = %+v (%v), want 2 updated", res, err)
	}
	for _, id := range []uuid.UUID{edited, same} {
		if r := f.row(id); r.title != "Coffee" || r.category != "Dining" || r.titleSource != "manual" || r.rule.Valid {
			t.Errorf("entry = %+v, want Coffee by hand", r)
		}
	}
	if r := f.row(other); r.title != "Bakery" {
		t.Errorf("other entry = %+v, want it left alone", r)
	}
	if rules, _ := labels.Rules(f.db, f.userID); len(rules) != 0 {
		t.Errorf("rules = %+v, want none", rules)
	}
	if err := labels.Undo(f.db, f.userID, *res.BatchID); err != nil {
		t.Fatal(err)
	}
	if r := f.row(same); r.title != " Coffe " {
		t.Errorf("after undo = %+v, want its old name", r)
	}
}
