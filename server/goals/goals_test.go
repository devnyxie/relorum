package goals

// Pure unit tests for resolveScheduleAmount and IsValidScheduleMode - no
// DB, same pattern as expenses/safe_to_spend_test.go.

import (
	"database/sql"
	"testing"
	"time"
)

func TestIsValidScheduleMode(t *testing.T) {
	cases := map[string]bool{"fixed": true, "auto": true, "off": false, "": false, "custom": false}
	for mode, want := range cases {
		if got := IsValidScheduleMode(mode); got != want {
			t.Errorf("IsValidScheduleMode(%q) = %v, want %v", mode, got, want)
		}
	}
}

func TestResolveScheduleAmount(t *testing.T) {
	now := time.Date(2026, 1, 15, 0, 0, 0, 0, time.UTC)
	const epsilon = 0.01

	t.Run("fixed returns the stored amount", func(t *testing.T) {
		amount, ok := resolveScheduleAmount(
			"fixed",
			sql.NullFloat64{Float64: 250, Valid: true},
			sql.NullFloat64{},
			sql.NullTime{},
			0,
			now,
		)
		if !ok || amount != 250 {
			t.Fatalf("got (%v, %v), want (250, true)", amount, ok)
		}
	})

	t.Run("fixed with no stored amount is not ok", func(t *testing.T) {
		_, ok := resolveScheduleAmount("fixed", sql.NullFloat64{}, sql.NullFloat64{}, sql.NullTime{}, 0, now)
		if ok {
			t.Fatal("want ok=false when the stored amount is NULL")
		}
	})

	t.Run("auto derives the live suggested pace", func(t *testing.T) {
		target := sql.NullFloat64{Float64: 1200, Valid: true}
		targetDate := sql.NullTime{Time: time.Date(2026, 4, 15, 0, 0, 0, 0, time.UTC), Valid: true}
		// 3 months remaining, 1200-300=900 left -> 300/mo.
		amount, ok := resolveScheduleAmount("auto", sql.NullFloat64{}, target, targetDate, 300, now)
		if !ok {
			t.Fatal("want ok=true when target/date/progress can derive a pace")
		}
		if diff := amount - 300; diff > epsilon || diff < -epsilon {
			t.Errorf("got amount=%v, want ~300", amount)
		}
	})

	t.Run("auto with no target/date is not ok", func(t *testing.T) {
		_, ok := resolveScheduleAmount("auto", sql.NullFloat64{}, sql.NullFloat64{}, sql.NullTime{}, 0, now)
		if ok {
			t.Fatal("want ok=false with no target/date to derive from")
		}
	})

	t.Run("auto already met is not ok", func(t *testing.T) {
		target := sql.NullFloat64{Float64: 500, Valid: true}
		targetDate := sql.NullTime{Time: time.Date(2026, 4, 15, 0, 0, 0, 0, time.UTC), Valid: true}
		_, ok := resolveScheduleAmount("auto", sql.NullFloat64{}, target, targetDate, 500, now)
		if ok {
			t.Fatal("want ok=false once progress already meets the target")
		}
	})
}
