package payments_test

import (
	"database/sql"
	"testing"
	"time"

	"github.com/devnyxie/relorum/payments"
	"github.com/google/uuid"
)

// insertPaymentSeries creates a minimal payment_series row directly (not via
// AttachTransactionToSeries, which this test isn't exercising) so
// UpdateSeriesFields can be tested against known starting category/clean_name
// values.
func insertPaymentSeries(t *testing.T, db *sql.DB, userID uuid.UUID, category, cleanName string) uuid.UUID {
	t.Helper()
	seriesID := uuid.New()
	today := time.Now().UTC().Format("2006-01-02")
	if _, err := db.Exec(
		`INSERT INTO payment_series (id, user_id, fingerprint, direction, currency, amount_mean, first_seen, last_seen, category, clean_name, status, account_id)
		 VALUES ($1,$2,'TEST FINGERPRINT','DBIT','PLN',10.00,$3,$3,$4,$5,'categorized', (SELECT id FROM accounts WHERE user_id=$2 ORDER BY created_at LIMIT 1))`,
		seriesID, userID, today, category, cleanName,
	); err != nil {
		t.Fatalf("creating test payment series: %v", err)
	}
	return seriesID
}

// TestUpdateSeriesFields_OmittedFieldsPreserved is the regression test for
// the bug UpdateSeriesFields was introduced to fix: the old
// CategorizePaymentSeries SQL it replaces always overwrote clean_name
// (clearing it to NULL whenever the caller omitted it), which is wrong for a
// general "just change the category, leave the name alone" edit.
func TestUpdateSeriesFields_OmittedFieldsPreserved(t *testing.T) {
	db := testDB(t)
	userID, _ := testBankAccount(t, db)
	seriesID := insertPaymentSeries(t, db, userID, "Groceries", "Old Name")
	svc := &payments.Service{DB: db}

	newCategory := "Dining"
	if err := svc.UpdateSeriesFields(seriesID, &newCategory, nil); err != nil {
		t.Fatalf("UpdateSeriesFields (category only): %v", err)
	}

	var category, cleanName string
	if err := db.QueryRow(`SELECT category, clean_name FROM payment_series WHERE id=$1`, seriesID).
		Scan(&category, &cleanName); err != nil {
		t.Fatalf("reading payment_series: %v", err)
	}
	if category != "Dining" {
		t.Errorf("category = %q, want %q", category, "Dining")
	}
	if cleanName != "Old Name" {
		t.Errorf("clean_name = %q, want it preserved as %q (omitted field must not be cleared)", cleanName, "Old Name")
	}

	newName := "New Name"
	if err := svc.UpdateSeriesFields(seriesID, nil, &newName); err != nil {
		t.Fatalf("UpdateSeriesFields (name only): %v", err)
	}
	if err := db.QueryRow(`SELECT category, clean_name FROM payment_series WHERE id=$1`, seriesID).
		Scan(&category, &cleanName); err != nil {
		t.Fatalf("reading payment_series: %v", err)
	}
	if category != "Dining" {
		t.Errorf("category = %q, want it preserved as %q (omitted field must not be cleared)", category, "Dining")
	}
	if cleanName != "New Name" {
		t.Errorf("clean_name = %q, want %q", cleanName, "New Name")
	}
}

// TestUpdateSeriesFields_CascadesToClusteredTransactions is the behavior the
// bug report asked for: editing one recurring payment should update every
// transaction already clustered into its series, not just the row the user
// clicked.
func TestUpdateSeriesFields_CascadesToClusteredTransactions(t *testing.T) {
	db := testDB(t)
	userID, accountID := testBankAccount(t, db)
	seriesID := insertPaymentSeries(t, db, userID, "Uncategorized", "")
	tx1 := insertBankTransaction(t, db, accountID, 3454.00)
	tx2 := insertBankTransaction(t, db, accountID, 3454.00)
	if _, err := db.Exec(`UPDATE bank_transactions SET series_id=$1 WHERE id IN ($2,$3)`, seriesID, tx1, tx2); err != nil {
		t.Fatalf("linking transactions to series: %v", err)
	}
	svc := &payments.Service{DB: db}

	category := "Bills & Subscriptions"
	name := "Rent"
	if err := svc.UpdateSeriesFields(seriesID, &category, &name); err != nil {
		t.Fatalf("UpdateSeriesFields: %v", err)
	}

	rows, err := db.Query(`SELECT category, category_manual, clean_merchant_name, clean_merchant_name_manual FROM bank_transactions WHERE id IN ($1,$2)`, tx1, tx2)
	if err != nil {
		t.Fatalf("reading transactions: %v", err)
	}
	defer rows.Close()
	count := 0
	for rows.Next() {
		count++
		var gotCategory, gotName string
		var categoryManual, nameManual bool
		if err := rows.Scan(&gotCategory, &categoryManual, &gotName, &nameManual); err != nil {
			t.Fatalf("scanning row: %v", err)
		}
		if gotCategory != category || !categoryManual {
			t.Errorf("transaction category = (%q, manual=%v), want (%q, manual=true)", gotCategory, categoryManual, category)
		}
		if gotName != name || !nameManual {
			t.Errorf("transaction name = (%q, manual=%v), want (%q, manual=true)", gotName, nameManual, name)
		}
	}
	if count != 2 {
		t.Fatalf("expected 2 transactions updated, scanned %d", count)
	}
}
