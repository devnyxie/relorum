package payments_test

import (
	"database/sql"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/devnyxie/relorum/payments"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

func seriesCall(t *testing.T, handler func(*echo.Context) error, userID, seriesID uuid.UUID) int {
	t.Helper()
	rec := httptest.NewRecorder()
	c := echo.New().NewContext(httptest.NewRequest(http.MethodPost, "/", nil), rec)
	c.Set("userID", userID)
	c.SetPathValues(echo.PathValues{{Name: "id", Value: seriesID.String()}})
	if err := handler(c); err != nil {
		t.Fatalf("handler: %v", err)
	}
	return rec.Code
}

func seriesStatus(t *testing.T, svc *payments.Service, id uuid.UUID) string {
	t.Helper()
	var status string
	if err := svc.DB.QueryRow(`SELECT status FROM payment_series WHERE id=$1`, id).Scan(&status); err != nil {
		t.Fatalf("reading status: %v", err)
	}
	return status
}

func linkableIDs(t *testing.T, svc *payments.Service, userID uuid.UUID) []string {
	t.Helper()
	rows, err := svc.DB.Query(
		`SELECT id FROM payment_series_resolved ps WHERE ps.user_id=$1`, userID)
	if err != nil {
		t.Fatalf("querying: %v", err)
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		_ = rows.Scan(&id)
		ids = append(ids, id)
	}
	return ids
}

func TestDismissThenRestorePaymentSeries(t *testing.T) {
	db := testDB(t)
	userID, _ := testBankAccount(t, db)
	seriesID := insertPaymentSeries(t, db, userID)
	svc := &payments.Service{DB: db}
	if _, err := db.Exec(`UPDATE payment_series SET status='open' WHERE id=$1`, seriesID); err != nil {
		t.Fatal(err)
	}

	if code := seriesCall(t, svc.RestorePaymentSeries, userID, seriesID); code != 404 {
		t.Errorf("restoring a non-dismissed series = %d, want 404", code)
	}
	if code := seriesCall(t, svc.DismissPaymentSeries, userID, seriesID); code != 200 {
		t.Fatalf("dismiss = %d, want 200", code)
	}
	if got := seriesStatus(t, svc, seriesID); got != "dismissed" {
		t.Errorf("status after dismiss = %q", got)
	}
	found := false
	for _, id := range linkableIDs(t, svc, userID) {
		found = found || id == seriesID.String()
	}
	if !found {
		t.Error("dismissed series must stay linkable")
	}

	if code := seriesCall(t, svc.RestorePaymentSeries, userID, seriesID); code != 200 {
		t.Fatalf("restore = %d, want 200", code)
	}
	if got := seriesStatus(t, svc, seriesID); got != "open" {
		t.Errorf("status after restore = %q", got)
	}
}

func TestDismissPaymentSeriesBatch_OnlyTheCallersSuggestions(t *testing.T) {
	db := testDB(t)
	userID, _ := testBankAccount(t, db)
	otherID, _ := testBankAccount(t, db)
	mine := insertPaymentSeries(t, db, userID)
	categorized := insertPaymentSeries(t, db, userID)
	theirs := insertPaymentSeries(t, db, otherID)
	svc := &payments.Service{DB: db}
	for id, status := range map[uuid.UUID]string{mine: "open", categorized: "categorized", theirs: "open"} {
		if _, err := db.Exec(`UPDATE payment_series SET status=$2 WHERE id=$1`, id, status); err != nil {
			t.Fatal(err)
		}
	}

	body := strings.NewReader(`{"ids":["` + mine.String() + `","` + categorized.String() + `","` + theirs.String() + `"]}`)
	rec := httptest.NewRecorder()
	c := echo.New().NewContext(httptest.NewRequest(http.MethodPost, "/", body), rec)
	c.Set("userID", userID)
	if err := svc.DismissPaymentSeriesBatch(c); err != nil {
		t.Fatalf("handler: %v", err)
	}
	if rec.Code != 200 {
		t.Fatalf("dismiss batch = %d, want 200", rec.Code)
	}
	for id, want := range map[uuid.UUID]string{mine: "dismissed", categorized: "categorized", theirs: "open"} {
		if got := seriesStatus(t, svc, id); got != want {
			t.Errorf("series %s status = %q, want %q", id, got, want)
		}
	}
}

// insertPaymentSeries creates a minimal payment_series row directly, not
// through AttachTransactionToSeries.
func insertPaymentSeries(t *testing.T, db *sql.DB, userID uuid.UUID) uuid.UUID {
	t.Helper()
	seriesID := uuid.New()
	today := time.Now().UTC().Format("2006-01-02")
	if _, err := db.Exec(
		`INSERT INTO payment_series (id, user_id, fingerprint, direction, currency, amount_mean, first_seen, last_seen, status, account_id)
		 VALUES ($1,$2,'TEST FINGERPRINT','DBIT','PLN',10.00,$3,$3,'categorized', (SELECT id FROM accounts WHERE user_id=$2 ORDER BY created_at LIMIT 1))`,
		seriesID, userID, today,
	); err != nil {
		t.Fatalf("creating test payment series: %v", err)
	}
	return seriesID
}
