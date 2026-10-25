package payments_test

import (
	"sync"
	"testing"

	"github.com/devnyxie/relorum/payments"
	"github.com/google/uuid"
)

// Several reconciles at once (a page firing its post-connect sync more than
// once) must end in one series per amount cluster, none left empty. All
// three charges start in one series, so every run has to split it and mint
// a new series - the step that used to leave each losing run's copy empty.
func TestReconcileSeries_ConcurrentRunsLeaveNoEmptySeries(t *testing.T) {
	db := testDB(t)
	userID, accountID := testBankAccount(t, db)
	seriesID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO payment_series (id, user_id, fingerprint, direction, currency, amount_mean, first_seen, last_seen, status, account_id)
		 VALUES ($1,$2,'TEST SHOP','DBIT','PLN',66,current_date,current_date,'open', (SELECT id FROM accounts WHERE user_id=$2 ORDER BY created_at LIMIT 1))`,
		seriesID, userID,
	); err != nil {
		t.Fatalf("creating series: %v", err)
	}
	for _, amount := range []float64{43.69, 43.80, 110.83} {
		txID := insertBankTransaction(t, db, accountID, amount)
		if _, err := db.Exec(`UPDATE bank_transactions SET fingerprint='TEST SHOP', series_id=$1 WHERE id=$2`, seriesID, txID); err != nil {
			t.Fatalf("placing transaction: %v", err)
		}
	}

	svc := payments.NewService(db)
	var wg sync.WaitGroup
	errs := make(chan error, 3)
	for range 3 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			errs <- svc.ReconcileSeries(userID)
		}()
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatalf("ReconcileSeries: %v", err)
		}
	}

	var total, empty int
	if err := db.QueryRow(
		`SELECT count(*), count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM bank_transactions t WHERE t.series_id = ps.id))
		 FROM payment_series ps WHERE ps.user_id = $1`, userID,
	).Scan(&total, &empty); err != nil {
		t.Fatalf("counting series: %v", err)
	}
	if total != 2 || empty != 0 {
		t.Errorf("got %d series (%d empty), want 2 (one per amount cluster), none empty", total, empty)
	}
}
