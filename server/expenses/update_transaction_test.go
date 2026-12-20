package expenses

// Exercises PATCH /bank/transactions/:id through the real handler, against
// the test Postgres (testdb).

import (
	"database/sql"
	"github.com/devnyxie/relorum/internal/testdb"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/devnyxie/relorum/labels"
	"github.com/devnyxie/relorum/payments"
	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/labstack/echo/v5"
)

func updateTxTestDB(t *testing.T) *sql.DB {
	t.Helper()
	db := testdb.Open(t)
	return db
}

// updateTxFixture sets up one user with one bank account, ready to hang
// transactions/series off of. Everything cascades from the user row on
// cleanup.
func updateTxFixture(t *testing.T, db *sql.DB) (userID, accountID uuid.UUID) {
	t.Helper()
	userID = uuid.New()
	if _, err := db.Exec(
		`INSERT INTO users (id, email, first_name, last_name, primary_currency) VALUES ($1,$2,'UpdateTx','Test','PLN')`,
		userID, "update-tx-test-"+userID.String()+"@example.invalid",
	); err != nil {
		t.Fatalf("creating test user: %v", err)
	}
	t.Cleanup(func() {
		if _, err := db.Exec(`DELETE FROM users WHERE id=$1`, userID); err != nil {
			t.Errorf("cleaning up test user: %v", err)
		}
	})

	connID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, created_at) VALUES ($1,$2,'Test Bank','PL','sess',now())`,
		connID, userID,
	); err != nil {
		t.Fatalf("creating test bank connection: %v", err)
	}

	accountID = uuid.New()
	if _, err := db.Exec(
		`INSERT INTO accounts (kind, color, id, connection_id, user_id, account_uid, currency, created_at) VALUES ('bank', 'blue', $1,$2,$3,$4,'PLN',now())`,
		accountID, connID, userID, "acct-"+accountID.String(),
	); err != nil {
		t.Fatalf("creating test bank account: %v", err)
	}
	return userID, accountID
}

func updateTxInsertTransaction(t *testing.T, db *sql.DB, accountID uuid.UUID) uuid.UUID {
	t.Helper()
	txID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, created_at)
		 VALUES ($1,$2,$3,$4,3454.00,'PLN','DBIT','Landlord',now())`,
		txID, accountID, "ext-"+txID.String(), time.Now().UTC().Format("2006-01-02"),
	); err != nil {
		t.Fatalf("creating test bank transaction: %v", err)
	}
	return txID
}

func updateTxInsertSeries(t *testing.T, db *sql.DB, userID uuid.UUID) uuid.UUID {
	t.Helper()
	seriesID := uuid.New()
	today := time.Now().UTC().Format("2006-01-02")
	if _, err := db.Exec(
		`INSERT INTO payment_series (id, user_id, fingerprint, direction, currency, amount_mean, first_seen, last_seen, status, account_id)
		 VALUES ($1,$2,'RENT FINGERPRINT','DBIT','PLN',3454.00,$3,$3,'open', (SELECT id FROM accounts WHERE user_id=$2 ORDER BY created_at LIMIT 1))`,
		seriesID, userID, today,
	); err != nil {
		t.Fatalf("creating test payment series: %v", err)
	}
	return seriesID
}

func updateTxInsertTrackedItem(t *testing.T, db *sql.DB, userID, seriesID uuid.UUID, name string) uuid.UUID {
	t.Helper()
	itemID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO tracked_items (id, user_id, name, type, currency) VALUES ($1,$2,$3,'obligation','PLN')`,
		itemID, userID, name,
	); err != nil {
		t.Fatalf("creating test tracked item: %v", err)
	}
	if _, err := db.Exec(
		`INSERT INTO item_rules (item_id, user_id, payee_fingerprint) SELECT $1, $2, fingerprint FROM payment_series WHERE id=$3`,
		itemID, userID, seriesID,
	); err != nil {
		t.Fatalf("making test item follow its bill: %v", err)
	}
	return itemID
}

func newPatchContext(t *testing.T, userID uuid.UUID, txID uuid.UUID, body string) (*echo.Context, *httptest.ResponseRecorder) {
	t.Helper()
	e := echo.New()
	req := httptest.NewRequest(http.MethodPatch, "/bank/transactions/"+txID.String(), strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	c := e.NewContext(req, rec)
	c.SetPathValues(echo.PathValues{{Name: "id", Value: txID.String()}})
	c.Set("userID", userID)
	return c, rec
}

// TestUpdateTransaction_NoSeries_UpdatesOnlyThatRow is the baseline: a
// one-off transaction with no series_id keeps today's exact single-row
// behavior.
func TestUpdateTransaction_NoSeries_UpdatesOnlyThatRow(t *testing.T) {
	db := updateTxTestDB(t)
	userID, accountID := updateTxFixture(t, db)
	tx1 := updateTxInsertTransaction(t, db, accountID)
	tx2 := updateTxInsertTransaction(t, db, accountID)
	svc := &Service{DB: db, Payments: &payments.Service{DB: db}}

	c, rec := newPatchContext(t, userID, tx1, `{"category":"Dining"}`)
	if err := svc.UpdateTransaction(c); err != nil {
		t.Fatalf("UpdateTransaction: %v", err)
	}
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}

	var cat1, cat2 sql.NullString
	if err := db.QueryRow(`SELECT category FROM transactions WHERE id=$1`, tx1).Scan(&cat1); err != nil {
		t.Fatalf("reading tx1: %v", err)
	}
	if err := db.QueryRow(`SELECT category FROM transactions WHERE id=$1`, tx2).Scan(&cat2); err != nil {
		t.Fatalf("reading tx2: %v", err)
	}
	if cat1.String != "Dining" {
		t.Errorf("tx1 category = %q, want %q", cat1.String, "Dining")
	}
	if cat2.Valid {
		t.Errorf("tx2 category = %q, want untouched (NULL)", cat2.String)
	}
}

// updateTxInSeries is two of the same recurring payment, clustered together.
func updateTxInSeries(t *testing.T, db *sql.DB) (userID, seriesID, tx1, tx2 uuid.UUID) {
	t.Helper()
	userID, accountID := updateTxFixture(t, db)
	seriesID = updateTxInsertSeries(t, db, userID)
	tx1 = updateTxInsertTransaction(t, db, accountID)
	tx2 = updateTxInsertTransaction(t, db, accountID)
	if _, err := db.Exec(`UPDATE transactions SET series_id=$1, fingerprint='RENT FINGERPRINT' WHERE id IN ($2,$3)`, seriesID, tx1, tx2); err != nil {
		t.Fatalf("linking transactions to series: %v", err)
	}
	return userID, seriesID, tx1, tx2
}

func patch(t *testing.T, svc *Service, userID, txID uuid.UUID, body string) {
	t.Helper()
	c, rec := newPatchContext(t, userID, txID, body)
	if err := svc.UpdateTransaction(c); err != nil {
		t.Fatalf("UpdateTransaction %s: %v", body, err)
	}
	if rec.Code != http.StatusOK {
		t.Fatalf("%s: status = %d, body = %s", body, rec.Code, rec.Body.String())
	}
}

func label(t *testing.T, db *sql.DB, txID uuid.UUID) (category, title, categorySource, titleSource string) {
	t.Helper()
	var cat, name sql.NullString
	if err := db.QueryRow(`SELECT category, clean_merchant_name, category_source, title_source FROM transactions WHERE id=$1`, txID).
		Scan(&cat, &name, &categorySource, &titleSource); err != nil {
		t.Fatalf("reading transaction: %v", err)
	}
	return cat.String, name.String, categorySource, titleSource
}

// Editing a recurring payment for the whole payee relabels the payments
// already there and, through the rule it saves, the next ones.
func TestUpdateTransaction_PayeeScope_RelabelsPastAndFuture(t *testing.T) {
	db := updateTxTestDB(t)
	userID, seriesID, tx1, tx2 := updateTxInSeries(t, db)
	svc := &Service{DB: db, Payments: &payments.Service{DB: db}}

	patch(t, svc, userID, tx1, `{"category":"Bills & Subscriptions","title":"Rent","scope":{"match":"payee","future":true}}`)
	for _, id := range []uuid.UUID{tx1, tx2} {
		if cat, name, cs, ts := label(t, db, id); cat != "Bills & Subscriptions" || name != "Rent" || cs != "rule" || ts != "rule" {
			t.Errorf("transaction = (%q, %q, %s, %s), want the rule's label", cat, name, cs, ts)
		}
	}

	_, accountID := updateTxAccount(t, db, userID)
	next := updateTxInsertTransaction(t, db, accountID)
	if _, err := db.Exec(`UPDATE transactions SET series_id=$1 WHERE id=$2`, seriesID, next); err != nil {
		t.Fatal(err)
	}
	if err := labels.Apply(db, userID); err != nil {
		t.Fatalf("labels.Apply: %v", err)
	}
	if cat, name, _, _ := label(t, db, next); cat != "Bills & Subscriptions" || name != "Rent" {
		t.Errorf("next payment = (%q, %q), want the rule's label", cat, name)
	}
}

// A payment an item follows keeps its item's name: renaming it relabels the
// payments and leaves the item alone.
func TestUpdateTransaction_TrackedItem_KeepsItemName(t *testing.T) {
	db := updateTxTestDB(t)
	userID, seriesID, tx1, tx2 := updateTxInSeries(t, db)
	itemID := updateTxInsertTrackedItem(t, db, userID, seriesID, "Rent")
	svc := &Service{DB: db, Payments: &payments.Service{DB: db}}

	patch(t, svc, userID, tx1, `{"title":"Apartment Rent","scope":{"match":"payee","future":true}}`)
	patch(t, svc, userID, tx1, `{"category":"Bills & Subscriptions","scope":{"match":"payee","future":true}}`)
	var itemName string
	if err := db.QueryRow(`SELECT name FROM tracked_items WHERE id=$1`, itemID).Scan(&itemName); err != nil {
		t.Fatal(err)
	}
	if cat, name, _, _ := label(t, db, tx2); cat != "Bills & Subscriptions" || name != "Apartment Rent" || itemName != "Rent" {
		t.Errorf("sibling (%q, %q), item %q; want the edits on the payments and the item untouched", cat, name, itemName)
	}
}

// Without a scope the edit is the clicked row's alone, by hand.
func TestUpdateTransaction_NoScope_UpdatesOnlyThatRow(t *testing.T) {
	db := updateTxTestDB(t)
	userID, _, tx1, tx2 := updateTxInSeries(t, db)
	svc := &Service{DB: db, Payments: &payments.Service{DB: db}}

	patch(t, svc, userID, tx1, `{"category":"Dining","title":"Birthday dinner"}`)
	if cat, name, cs, ts := label(t, db, tx1); cat != "Dining" || name != "Birthday dinner" || cs != "manual" || ts != "manual" {
		t.Errorf("tx1 = (%q, %q, %s, %s), want the edit, by hand", cat, name, cs, ts)
	}
	if cat, _, cs, _ := label(t, db, tx2); cat != "" || cs != "auto" {
		t.Errorf("sibling = (%q, %s), want untouched", cat, cs)
	}
	var rules int
	if err := db.QueryRow(`SELECT count(*) FROM label_rules WHERE user_id=$1`, userID).Scan(&rules); err != nil || rules != 0 {
		t.Errorf("rules = %d (%v), want none", rules, err)
	}
}

// A second edit lands on rows the first one labelled: a rule's label is
// the user's to change.
func TestUpdateTransaction_ReEdit_Applies(t *testing.T) {
	db := updateTxTestDB(t)
	userID, _, tx1, tx2 := updateTxInSeries(t, db)
	svc := &Service{DB: db, Payments: &payments.Service{DB: db}}

	for _, category := range []string{"Dining", "Groceries"} {
		patch(t, svc, userID, tx1, `{"category":"`+category+`","scope":{"match":"payee","future":true}}`)
	}
	cat1, _, _, _ := label(t, db, tx1)
	cat2, _, _, _ := label(t, db, tx2)
	if cat1 != "Groceries" || cat2 != "Groceries" {
		t.Errorf("categories = (%q, %q), want the second edit on both", cat1, cat2)
	}
	var rules int
	if err := db.QueryRow(`SELECT count(*) FROM label_rules WHERE user_id=$1`, userID).Scan(&rules); err != nil || rules != 1 {
		t.Errorf("rules = %d (%v), want the one rule, updated", rules, err)
	}
}

func updateTxAccount(t *testing.T, db *sql.DB, userID uuid.UUID) (uuid.UUID, uuid.UUID) {
	t.Helper()
	var accountID uuid.UUID
	if err := db.QueryRow(`SELECT id FROM accounts WHERE user_id=$1`, userID).Scan(&accountID); err != nil {
		t.Fatal(err)
	}
	return userID, accountID
}

// TestReportTransaction_StoresReasonAndSuggestedFix: the report keeps the
// snapshot of what the app showed next to what the reporter says it should be.
func TestReportTransaction_StoresReasonAndSuggestedFix(t *testing.T) {
	db := updateTxTestDB(t)
	userID, accountID := updateTxFixture(t, db)
	txID := updateTxInsertTransaction(t, db, accountID)
	svc := &Service{DB: db, Payments: &payments.Service{DB: db}}

	bad, badRec := newPatchContext(t, userID, txID, `{"reason":"because"}`)
	if err := svc.ReportTransaction(bad); err != nil {
		t.Fatalf("ReportTransaction: %v", err)
	}
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("unknown reason status = %d, want 400", badRec.Code)
	}

	c, rec := newPatchContext(t, userID, txID, `{"reason":"wrong_category","note":"  it's my landlord  ","suggested_title":"Rent","suggested_category":"Bills & Subscriptions"}`)
	if err := svc.ReportTransaction(c); err != nil {
		t.Fatalf("ReportTransaction: %v", err)
	}
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}

	var reason, note, title, category, counterparty string
	if err := db.QueryRow(
		`SELECT reason, note, suggested_title, suggested_category, counterparty_name FROM transaction_reports WHERE transaction_id=$1`, txID,
	).Scan(&reason, &note, &title, &category, &counterparty); err != nil {
		t.Fatalf("reading report: %v", err)
	}
	if reason != "wrong_category" || note != "it's my landlord" || title != "Rent" || category != "Bills & Subscriptions" || counterparty != "Landlord" {
		t.Errorf("report = (%q, %q, %q, %q, %q)", reason, note, title, category, counterparty)
	}
}
