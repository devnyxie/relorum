package items_test

// Covers the planning_visibility/predictionConfidence contract added by
// 00022_item_planning_visibility.sql: which items ShowInPlanning resolves
// to visible/hidden under "auto", and when PredictionConfidence is
// "estimated" (too few real charges to trust the schedule) vs "measured".
// Same real-Postgres, skip-if-unreachable convention as this package's
// other tests (see testDB).

import (
	"database/sql"
	"testing"
	"time"

	"github.com/devnyxie/relorum/items"
)

func TestShowInPlanning_ShopItem_AlwaysOverrideShows(t *testing.T) {
	f := newBankFixture(t)
	shop := f.merchant("Test Zabka")
	f.series(valid(shop), 12.05, nil, 3)

	tx, err := f.db.Begin()
	if err != nil {
		t.Fatalf("begin: %v", err)
	}
	defer tx.Rollback()
	id, err := items.CreateFromBank(tx, f.userID, "consumable", "Zabka", sql.NullString{}, items.Schedule{MinDays: 2, MaxDays: 4}, "always", items.BankSource{MerchantID: valid(shop)}, f.today)
	if err != nil {
		t.Fatalf("CreateFromBank: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}

	if !f.load(id).ShowInPlanning {
		t.Error("expected planningVisibility='always' to override the auto-hide rule for a whole-shop item")
	}
}

func TestPredictionConfidence_OneChargeIsEstimated(t *testing.T) {
	f := newBankFixture(t)
	bill, _ := f.series(valid(f.merchant("Test New")), 45, nil, 2)
	item := f.item("obligation", items.BankSource{SeriesID: valid(bill)})

	if item.PredictionConfidence != "estimated" {
		t.Errorf("expected 'estimated' with one charge, got %q", item.PredictionConfidence)
	}
	if !item.ShowInPlanning {
		t.Error("a bill shows on planning views under 'auto' however few charges it has")
	}
}

func TestShowInPlanning_ManualCadenceItem_AutoShowsAndMeasured(t *testing.T) {
	db := testDB(t)
	userID := testUser(t, db)

	today := time.Now().UTC().Truncate(24 * time.Hour)
	price := 50.0
	itemID, err := items.CadenceCreate(db, userID, "obligation", "Rent", "PLN", sql.NullString{}, &price, 30, today.AddDate(0, 0, -10), "auto")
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
	itemID, err := items.CadenceCreate(db, userID, "obligation", "Rent", "PLN", sql.NullString{}, &price, 30, today.AddDate(0, 0, -10), "never")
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
