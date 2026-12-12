package expenses

// Connects to the same dev Postgres as server/payments/series_test.go's
// testDB (same skip-cleanly-if-unreachable convention) - UpdateTransaction's
// series/tracked-item branching is exactly the SQL join logic this bug fix
// is about, so it's worth exercising through the real handler rather than
// only through payments.UpdateSeriesFields in isolation.

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/devnyxie/relorum/payments"
	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/joho/godotenv"
	"github.com/labstack/echo/v5"
)

func updateTxTestDB(t *testing.T) *sql.DB {
	t.Helper()
	_ = godotenv.Load("../.env")
	user := os.Getenv("POSTGRES_USER")
	pass := os.Getenv("POSTGRES_PASSWORD")
	port := os.Getenv("POSTGRES_PORT")
	name := os.Getenv("POSTGRES_DB")
	host := os.Getenv("POSTGRES_HOST")
	if user == "" || pass == "" || port == "" || name == "" || host == "" {
		t.Skip("Postgres connection env vars not set (see server/.env) - skipping integration test")
	}
	dsn := fmt.Sprintf("postgres://%s:%s@%s:%s/%s?sslmode=disable", user, pass, host, port, name)
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatalf("sql.Open: %v", err)
	}
	if err := db.Ping(); err != nil {
		t.Skipf("Postgres not reachable at %s:%s - skipping integration test (%v)", host, port, err)
	}
	t.Cleanup(func() { db.Close() })
	return db
}

// updateTxFixture sets up one user with one bank account, ready to hang
// transactions/series off of. Everything cascades from the user row on
// cleanup.
func updateTxFixture(t *testing.T, db *sql.DB) (userID, accountID uuid.UUID) {
	t.Helper()
	userID = uuid.New()
	if _, err := db.Exec(
		`INSERT INTO users (id, username, email, first_name, last_name, primary_currency) VALUES ($1,$2,$3,'UpdateTx','Test','PLN')`,
		userID, "update-tx-test-"+userID.String(), "update-tx-test-"+userID.String()+"@example.invalid",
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
		`INSERT INTO bank_transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, created_at)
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
		`INSERT INTO item_rules (item_id, user_id, kind, series_id) VALUES ($1,$2,'series',$3)`,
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
	if err := db.QueryRow(`SELECT category FROM bank_transactions WHERE id=$1`, tx1).Scan(&cat1); err != nil {
		t.Fatalf("reading tx1: %v", err)
	}
	if err := db.QueryRow(`SELECT category FROM bank_transactions WHERE id=$1`, tx2).Scan(&cat2); err != nil {
		t.Fatalf("reading tx2: %v", err)
	}
	if cat1.String != "Dining" {
		t.Errorf("tx1 category = %q, want %q", cat1.String, "Dining")
	}
	if cat2.Valid {
		t.Errorf("tx2 category = %q, want untouched (NULL)", cat2.String)
	}
}

// TestUpdateTransaction_SeriesWithoutTrackedItem_CascadesToSibling is the
// bug this fix addresses: editing a recurring payment (e.g. rent, clustered
// into a payment_series but not yet tracked as an item) must update every
// transaction already in the cluster, not just the one edited.
func TestUpdateTransaction_SeriesWithoutTrackedItem_CascadesToSibling(t *testing.T) {
	db := updateTxTestDB(t)
	userID, accountID := updateTxFixture(t, db)
	seriesID := updateTxInsertSeries(t, db, userID)
	tx1 := updateTxInsertTransaction(t, db, accountID)
	tx2 := updateTxInsertTransaction(t, db, accountID)
	if _, err := db.Exec(`UPDATE bank_transactions SET series_id=$1 WHERE id IN ($2,$3)`, seriesID, tx1, tx2); err != nil {
		t.Fatalf("linking transactions to series: %v", err)
	}
	svc := &Service{DB: db, Payments: &payments.Service{DB: db}}

	c, rec := newPatchContext(t, userID, tx1, `{"category":"Bills & Subscriptions","title":"Rent"}`)
	if err := svc.UpdateTransaction(c); err != nil {
		t.Fatalf("UpdateTransaction: %v", err)
	}
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}

	rows, err := db.Query(`SELECT category, clean_merchant_name FROM bank_transactions WHERE id IN ($1,$2)`, tx1, tx2)
	if err != nil {
		t.Fatalf("reading transactions: %v", err)
	}
	defer rows.Close()
	count := 0
	for rows.Next() {
		count++
		var category, name string
		if err := rows.Scan(&category, &name); err != nil {
			t.Fatalf("scanning row: %v", err)
		}
		if category != "Bills & Subscriptions" || name != "Rent" {
			t.Errorf("transaction = (%q, %q), want (%q, %q) on both clustered rows", category, name, "Bills & Subscriptions", "Rent")
		}
	}
	if count != 2 {
		t.Fatalf("expected 2 transactions to reflect the edit, scanned %d", count)
	}
}

// TestUpdateTransaction_TrackedItem_TitleRejectedCategoryCascades covers the
// item-linked case: the tracked item's name is canonical, so a title edit
// on one of its transactions is rejected (409, pointing at the item)
// instead of silently drifting from the item's name - but a category edit,
// a separate taxonomy from the item's own category, still cascades.
func TestUpdateTransaction_TrackedItem_TitleRejectedCategoryCascades(t *testing.T) {
	db := updateTxTestDB(t)
	userID, accountID := updateTxFixture(t, db)
	seriesID := updateTxInsertSeries(t, db, userID)
	itemID := updateTxInsertTrackedItem(t, db, userID, seriesID, "Rent")
	tx1 := updateTxInsertTransaction(t, db, accountID)
	tx2 := updateTxInsertTransaction(t, db, accountID)
	if _, err := db.Exec(`UPDATE bank_transactions SET series_id=$1 WHERE id IN ($2,$3)`, seriesID, tx1, tx2); err != nil {
		t.Fatalf("linking transactions to series: %v", err)
	}
	svc := &Service{DB: db, Payments: &payments.Service{DB: db}}

	titleC, titleRec := newPatchContext(t, userID, tx1, `{"title":"Apartment Rent"}`)
	if err := svc.UpdateTransaction(titleC); err != nil {
		t.Fatalf("UpdateTransaction (title): %v", err)
	}
	if titleRec.Code != http.StatusConflict {
		t.Fatalf("status = %d, want 409, body = %s", titleRec.Code, titleRec.Body.String())
	}
	var body map[string]any
	if err := json.Unmarshal(titleRec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decoding response: %v", err)
	}
	if body["trackedItemId"] != itemID.String() {
		t.Errorf("trackedItemId = %v, want %v", body["trackedItemId"], itemID)
	}
	if body["trackedItemName"] != "Rent" {
		t.Errorf("trackedItemName = %v, want %q", body["trackedItemName"], "Rent")
	}

	catC, catRec := newPatchContext(t, userID, tx1, `{"category":"Bills & Subscriptions"}`)
	if err := svc.UpdateTransaction(catC); err != nil {
		t.Fatalf("UpdateTransaction (category): %v", err)
	}
	if catRec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", catRec.Code, catRec.Body.String())
	}
	var cat2 string
	if err := db.QueryRow(`SELECT category FROM bank_transactions WHERE id=$1`, tx2).Scan(&cat2); err != nil {
		t.Fatalf("reading tx2: %v", err)
	}
	if cat2 != "Bills & Subscriptions" {
		t.Errorf("sibling transaction category = %q, want the category edit to have cascaded to it too", cat2)
	}
}

// TestUpdateTransaction_ApplyToSeriesFalse_UpdatesOnlyThatRow: opting out of
// the series-wide edit relabels the clicked row alone, leaving the series'
// own label and its other members untouched.
func TestUpdateTransaction_ApplyToSeriesFalse_UpdatesOnlyThatRow(t *testing.T) {
	db := updateTxTestDB(t)
	userID, accountID := updateTxFixture(t, db)
	seriesID := updateTxInsertSeries(t, db, userID)
	tx1 := updateTxInsertTransaction(t, db, accountID)
	tx2 := updateTxInsertTransaction(t, db, accountID)
	if _, err := db.Exec(`UPDATE bank_transactions SET series_id=$1 WHERE id IN ($2,$3)`, seriesID, tx1, tx2); err != nil {
		t.Fatalf("linking transactions to series: %v", err)
	}
	svc := &Service{DB: db, Payments: &payments.Service{DB: db}}

	c, rec := newPatchContext(t, userID, tx1, `{"category":"Dining","title":"Birthday dinner","apply_to_series":false}`)
	if err := svc.UpdateTransaction(c); err != nil {
		t.Fatalf("UpdateTransaction: %v", err)
	}
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}

	var cat1, name1, cat2, seriesCat sql.NullString
	if err := db.QueryRow(`SELECT category, clean_merchant_name FROM bank_transactions WHERE id=$1`, tx1).Scan(&cat1, &name1); err != nil {
		t.Fatalf("reading tx1: %v", err)
	}
	if err := db.QueryRow(`SELECT category FROM bank_transactions WHERE id=$1`, tx2).Scan(&cat2); err != nil {
		t.Fatalf("reading tx2: %v", err)
	}
	if err := db.QueryRow(`SELECT category FROM payment_series WHERE id=$1`, seriesID).Scan(&seriesCat); err != nil {
		t.Fatalf("reading series: %v", err)
	}
	if cat1.String != "Dining" || name1.String != "Birthday dinner" {
		t.Errorf("tx1 = (%q, %q), want (%q, %q)", cat1.String, name1.String, "Dining", "Birthday dinner")
	}
	if cat2.Valid {
		t.Errorf("sibling category = %q, want untouched (NULL)", cat2.String)
	}
	if seriesCat.Valid {
		t.Errorf("series category = %q, want untouched (NULL)", seriesCat.String)
	}
}

// TestUpdateTransaction_ReEdit_Applies guards against a manual edit being
// frozen forever: a second edit of an already hand-edited row (and a second
// series-wide edit) must land, not be clamped back to the first one.
func TestUpdateTransaction_ReEdit_Applies(t *testing.T) {
	db := updateTxTestDB(t)
	userID, accountID := updateTxFixture(t, db)
	seriesID := updateTxInsertSeries(t, db, userID)
	tx1 := updateTxInsertTransaction(t, db, accountID)
	tx2 := updateTxInsertTransaction(t, db, accountID)
	if _, err := db.Exec(`UPDATE bank_transactions SET series_id=$1 WHERE id IN ($2,$3)`, seriesID, tx1, tx2); err != nil {
		t.Fatalf("linking transactions to series: %v", err)
	}
	svc := &Service{DB: db, Payments: &payments.Service{DB: db}}

	for _, category := range []string{"Dining", "Groceries"} {
		c, rec := newPatchContext(t, userID, tx1, `{"category":"`+category+`"}`)
		if err := svc.UpdateTransaction(c); err != nil {
			t.Fatalf("UpdateTransaction: %v", err)
		}
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
		}
	}

	var cat1, cat2 string
	if err := db.QueryRow(`SELECT category FROM bank_transactions WHERE id=$1`, tx1).Scan(&cat1); err != nil {
		t.Fatalf("reading tx1: %v", err)
	}
	if err := db.QueryRow(`SELECT category FROM bank_transactions WHERE id=$1`, tx2).Scan(&cat2); err != nil {
		t.Fatalf("reading tx2: %v", err)
	}
	if cat1 != "Groceries" || cat2 != "Groceries" {
		t.Errorf("categories = (%q, %q), want the second series-wide edit on both", cat1, cat2)
	}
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
