package items_test

// Covers the planning_visibility/predictionConfidence contract added by
// 00022_item_planning_visibility.sql: which items ShowInPlanning resolves
// to visible/hidden under "auto", and which enrichment paths mark
// PredictionConfidence "estimated" (a fabricated 30-day placeholder cadence)
// vs "measured" (a real computed average). Same real-Postgres, skip-if-
// unreachable convention as this package's other tests (see testDB).

import (
	"database/sql"
	"testing"
	"time"

	"github.com/devnyxie/relorum/items"
	"github.com/google/uuid"
)

func TestShowInPlanning_BindingItem_ThinDataIsHiddenAndEstimated(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)

	// Only one matching transaction - below the 2-sample threshold
	// EnrichItems needs to measure a real gap, so it falls back to the
	// 30-day placeholder.
	testBankTransactionForUser(t, db, userID, "Groceries", 20.00, 3)

	itemID, err := items.CreateFromBinding(db, userID, "obligation", "Groceries tracker", "Household", "category", "Groceries", uuid.NullUUID{}, "", "auto")
	if err != nil {
		t.Fatalf("CreateFromBinding: %v", err)
	}

	today := time.Now().UTC().Truncate(24 * time.Hour)
	item, err := items.LoadSingleItem(db, today, userID, itemID)
	if err != nil {
		t.Fatalf("LoadSingleItem: %v", err)
	}

	if item.ShowInPlanning {
		t.Error("expected a binding-tracked item under 'auto' to be hidden from planning views")
	}
	if item.PlanningVisibility != "auto" {
		t.Errorf("expected planningVisibility='auto', got %q", item.PlanningVisibility)
	}
	if item.PredictionConfidence != "estimated" {
		t.Errorf("expected predictionConfidence='estimated' with only 1 matched transaction, got %q", item.PredictionConfidence)
	}
}

func TestShowInPlanning_BindingItem_EnoughDataIsMeasuredButStillHidden(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)

	testBankTransactionForUser(t, db, userID, "Groceries", 20.00, 12)
	testBankTransactionForUser(t, db, userID, "Groceries", 30.00, 6)
	testBankTransactionForUser(t, db, userID, "Groceries", 40.00, 0)

	itemID, err := items.CreateFromBinding(db, userID, "obligation", "Groceries tracker", "Household", "category", "Groceries", uuid.NullUUID{}, "", "auto")
	if err != nil {
		t.Fatalf("CreateFromBinding: %v", err)
	}

	today := time.Now().UTC().Truncate(24 * time.Hour)
	item, err := items.LoadSingleItem(db, today, userID, itemID)
	if err != nil {
		t.Fatalf("LoadSingleItem: %v", err)
	}

	if item.PredictionConfidence != "measured" {
		t.Errorf("expected predictionConfidence='measured' with 3 matched transactions, got %q", item.PredictionConfidence)
	}
	// Still hidden under "auto" - a real measured average doesn't change
	// that a binding is an aggregate, not one scheduled obligation.
	if item.ShowInPlanning {
		t.Error("expected a binding-tracked item under 'auto' to stay hidden from planning views even with measured data")
	}
}

func TestShowInPlanning_BindingItem_AlwaysOverrideShows(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)

	testBankTransactionForUser(t, db, userID, "Groceries", 20.00, 3)

	itemID, err := items.CreateFromBinding(db, userID, "obligation", "Groceries tracker", "Household", "category", "Groceries", uuid.NullUUID{}, "", "always")
	if err != nil {
		t.Fatalf("CreateFromBinding: %v", err)
	}

	today := time.Now().UTC().Truncate(24 * time.Hour)
	item, err := items.LoadSingleItem(db, today, userID, itemID)
	if err != nil {
		t.Fatalf("LoadSingleItem: %v", err)
	}

	if !item.ShowInPlanning {
		t.Error("expected planningVisibility='always' to override the auto-hide rule for a binding-tracked item")
	}
}

func TestShowInPlanning_ManualCadenceItem_AutoShowsAndMeasured(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)

	today := time.Now().UTC().Truncate(24 * time.Hour)
	price := 50.0
	itemID, err := items.CadenceCreate(db, userID, "obligation", "Rent", "Finance", sql.NullString{}, &price, 30, today.AddDate(0, 0, -10), today, "auto")
	if err != nil {
		t.Fatalf("CadenceCreate: %v", err)
	}

	item, err := items.LoadSingleItem(db, today, userID, itemID)
	if err != nil {
		t.Fatalf("LoadSingleItem: %v", err)
	}

	if !item.ShowInPlanning {
		t.Error("expected a manually-tracked cadence item under 'auto' to show on planning views")
	}
	if item.PredictionConfidence != "measured" {
		t.Errorf("expected predictionConfidence='measured' for a manually-tracked item, got %q", item.PredictionConfidence)
	}
}

func TestShowInPlanning_ManualItem_NeverOverrideHides(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)

	today := time.Now().UTC().Truncate(24 * time.Hour)
	price := 50.0
	itemID, err := items.CadenceCreate(db, userID, "obligation", "Rent", "Finance", sql.NullString{}, &price, 30, today.AddDate(0, 0, -10), today, "never")
	if err != nil {
		t.Fatalf("CadenceCreate: %v", err)
	}

	item, err := items.LoadSingleItem(db, today, userID, itemID)
	if err != nil {
		t.Fatalf("LoadSingleItem: %v", err)
	}

	if item.ShowInPlanning {
		t.Error("expected planningVisibility='never' to hide an otherwise-visible manual item")
	}
}

// testPaymentSeriesForUser inserts a throwaway payment_series row (and its
// one backing bank_transactions row) for an already-existing user -
// avgIntervalDays nil leaves the series' own cadence cache unset, matching
// a brand-new series with too little history to have computed one yet.
func testPaymentSeriesForUser(t *testing.T, db *sql.DB, userID uuid.UUID, amount float64, daysAgo int, avgIntervalDays *float64) uuid.UUID {
	t.Helper()
	seriesID := uuid.New()
	bookingDate := time.Now().UTC().AddDate(0, 0, -daysAgo)
	if _, err := db.Exec(
		`INSERT INTO payment_series (id, user_id, fingerprint, direction, currency, amount_mean, occurrence_count, first_seen, last_seen, avg_interval_days, status)
		 VALUES ($1,$2,'TEST FP',$3,'PLN',$4,1,$5,$5,$6,'tracked')`,
		seriesID, userID, "DBIT", amount, bookingDate.Format("2006-01-02"), avgIntervalDays,
	); err != nil {
		t.Fatalf("creating test payment series: %v", err)
	}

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
	if _, err := db.Exec(
		`INSERT INTO bank_transactions (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, series_id, created_at)
		 VALUES ($1,$2,$3,$4,$5,'PLN','DBIT','Test Merchant',$6,now())`,
		txID, accID, "ext-"+txID.String(), bookingDate.Format("2006-01-02"), amount, seriesID,
	); err != nil {
		t.Fatalf("creating test bank transaction: %v", err)
	}
	return seriesID
}

func TestShowInPlanning_BrandNewSeries_IsEstimatedButShown(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)

	// One transaction, no cached avg_interval_days - the tier-3 fallback
	// (enrich.go's "brand-new series, no cadence signal anywhere yet").
	seriesID := testPaymentSeriesForUser(t, db, userID, 45.00, 2, nil)

	itemID, err := items.CreateFromSeries(db, userID, seriesID, "obligation", "New subscription", "Digital", "auto")
	if err != nil {
		t.Fatalf("CreateFromSeries: %v", err)
	}

	today := time.Now().UTC().Truncate(24 * time.Hour)
	item, err := items.LoadSingleItem(db, today, userID, itemID)
	if err != nil {
		t.Fatalf("LoadSingleItem: %v", err)
	}

	if item.PredictionConfidence != "estimated" {
		t.Errorf("expected predictionConfidence='estimated' for a brand-new series with 1 transaction and no cached cadence, got %q", item.PredictionConfidence)
	}
	// Unlike a binding, a series links one specific real payment - it
	// should still show on planning views under "auto", just flagged as an
	// estimate.
	if !item.ShowInPlanning {
		t.Error("expected a series-linked item under 'auto' to show on planning views regardless of prediction confidence")
	}
}
