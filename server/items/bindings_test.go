package items_test

// No test-database provisioning convention exists in this repo yet - these
// connect directly to the same dev Postgres server/main.go uses (see
// server/.env) and skip cleanly if it isn't reachable, same as this
// package's other tests.

import (
	"database/sql"
	"testing"
	"time"

	"github.com/devnyxie/relorum/items"
	"github.com/google/uuid"
)

// testBankTransactionForUser inserts a throwaway bank_connections +
// bank_accounts + one bank_transactions row for an already-existing user,
// categorized as category. Cascades away with the user (see testUser).
func testBankTransactionForUser(t *testing.T, db *sql.DB, userID uuid.UUID, category string, amount float64, daysAgo int) {
	t.Helper()
	connID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, created_at) VALUES ($1,$2,'Test Bank','PL','sess',now())`,
		connID, userID,
	); err != nil {
		t.Fatalf("creating test bank connection: %v", err)
	}
	accID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO bank_accounts (id, connection_id, account_uid, created_at) VALUES ($1,$2,$3,now())`,
		accID, connID, "acct-"+accID.String(),
	); err != nil {
		t.Fatalf("creating test bank account: %v", err)
	}
	txID := uuid.New()
	bookingDate := time.Now().UTC().AddDate(0, 0, -daysAgo).Format("2006-01-02")
	if _, err := db.Exec(
		`INSERT INTO bank_transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, category, created_at)
		 VALUES ($1,$2,$3,$4,$5,'PLN','DBIT','Test Shop',$6,now())`,
		txID, accID, "ext-"+txID.String(), bookingDate, amount, category,
	); err != nil {
		t.Fatalf("creating test bank transaction: %v", err)
	}
}

// TestCreateFromBinding_CategoryDerivesLiveStats is an end-to-end check of
// the new category binding: create three real Groceries transactions on
// different days, bind an item to "Groceries", and confirm EnrichItems
// (via LoadSingleItem) derives occurrence count/price/cadence from them -
// the same live-derivation contract a series-linked item already has,
// generalized to a category instead of one payment_series.
func TestCreateFromBinding_CategoryDerivesLiveStats(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)

	testBankTransactionForUser(t, db, userID, "Groceries", 20.00, 12)
	testBankTransactionForUser(t, db, userID, "Groceries", 30.00, 6)
	testBankTransactionForUser(t, db, userID, "Groceries", 40.00, 0)
	// A Dining transaction must never count toward a Groceries binding.
	testBankTransactionForUser(t, db, userID, "Dining", 999.00, 0)

	itemID, err := items.CreateFromBinding(db, userID, "obligation", "Groceries tracker", "Household", "category", "Groceries", uuid.NullUUID{}, "")
	if err != nil {
		t.Fatalf("CreateFromBinding: %v", err)
	}

	today := time.Now().UTC().Truncate(24 * time.Hour)
	item, err := items.LoadSingleItem(db, today, userID, itemID)
	if err != nil {
		t.Fatalf("LoadSingleItem: %v", err)
	}

	if item.Binding == nil {
		t.Fatalf("expected item.Binding to be set, got nil")
	}
	if item.Binding.Kind != "category" {
		t.Errorf("expected binding kind 'category', got %q", item.Binding.Kind)
	}
	if item.Binding.OccurrenceCount != 3 {
		t.Errorf("expected occurrenceCount=3 (Dining transaction must not count), got %d", item.Binding.OccurrenceCount)
	}
	wantMean := (20.00 + 30.00 + 40.00) / 3
	if diff := item.Binding.AmountMean - wantMean; diff > 0.01 || diff < -0.01 {
		t.Errorf("expected amountMean=%.2f, got %.2f", wantMean, item.Binding.AmountMean)
	}
	if item.Price == nil || *item.Price != item.Binding.AmountMean {
		t.Errorf("expected item.Price to mirror binding.AmountMean, got %v", item.Price)
	}
	if item.AvgIntervalDays != 6 {
		t.Errorf("expected avgIntervalDays=6 (12 and 6 days ago, then today - two 6-day gaps), got %d", item.AvgIntervalDays)
	}
	if len(item.History) != 3 {
		t.Errorf("expected 3 history entries, got %d", len(item.History))
	}
}

// TestTrackedItemsBindingConstraints exercises the DB-level CHECK
// constraints added by 00012_item_bindings.sql directly (not through Go
// validation) - the actual enforcement the application code relies on.
func TestTrackedItemsBindingConstraints(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)

	t.Run("two binding kinds at once is rejected", func(t *testing.T) {
		_, err := db.Exec(
			`INSERT INTO tracked_items (id, user_id, name, type, category, created_at, binding_kind, binding_category, binding_keyword)
			 VALUES ($1,$2,'Test','obligation','Household',now(),'category','Groceries','foo')`,
			uuid.New(), userID,
		)
		if err == nil {
			t.Fatal("expected an error inserting a row with both binding_category and binding_keyword set, got none")
		}
	})

	t.Run("series_id and binding_kind together is rejected", func(t *testing.T) {
		seriesID := uuid.New()
		if _, err := db.Exec(
			`INSERT INTO payment_series (id, user_id, fingerprint, direction, currency, amount_mean, occurrence_count, first_seen, last_seen, status)
			 VALUES ($1,$2,'TEST FP','DBIT','PLN',10,1,now(),now(),'pending')`,
			seriesID, userID,
		); err != nil {
			t.Fatalf("creating test series: %v", err)
		}
		_, err := db.Exec(
			`INSERT INTO tracked_items (id, user_id, name, type, category, created_at, series_id, binding_kind, binding_category)
			 VALUES ($1,$2,'Test','obligation','Household',now(),$3,'category','Groceries')`,
			uuid.New(), userID, seriesID,
		)
		if err == nil {
			t.Fatal("expected an error inserting a row with both series_id and binding_kind set, got none")
		}
	})

	t.Run("a valid category binding is accepted", func(t *testing.T) {
		_, err := db.Exec(
			`INSERT INTO tracked_items (id, user_id, name, type, category, created_at, binding_kind, binding_category)
			 VALUES ($1,$2,'Test','obligation','Household',now(),'category','Groceries')`,
			uuid.New(), userID,
		)
		if err != nil {
			t.Fatalf("expected a valid category binding to insert cleanly, got: %v", err)
		}
	})
}
