package wishes

// Pure unit tests for the schedule helpers - no DB.

import (
	"database/sql"
	"github.com/google/uuid"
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

func TestLastFiredAfterWrite(t *testing.T) {
	now := time.Date(2026, 9, 29, 12, 0, 0, 0, time.UTC)
	september := sql.NullTime{Time: time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC), Valid: true}
	august := sql.NullTime{Time: time.Date(2026, 8, 1, 0, 0, 0, 0, time.UTC), Valid: true}

	t.Run("day already passed marks this month handled, no backdated deposit", func(t *testing.T) {
		got := lastFiredAfterWrite(sql.NullTime{}, 1, now)
		if !got.Valid || !got.Time.Equal(september.Time) {
			t.Fatalf("got %v, want September", got)
		}
	})

	t.Run("resuming keeps an already-handled month", func(t *testing.T) {
		got := lastFiredAfterWrite(september, 1, now)
		if !got.Time.Equal(september.Time) {
			t.Fatalf("got %v, want September", got)
		}
	})

	t.Run("stale month is moved up when the day has passed", func(t *testing.T) {
		got := lastFiredAfterWrite(august, 5, now)
		if !got.Time.Equal(september.Time) {
			t.Fatalf("got %v, want September", got)
		}
	})

	t.Run("day still ahead this month leaves it to fire normally", func(t *testing.T) {
		early := time.Date(2026, 9, 10, 12, 0, 0, 0, time.UTC)
		if got := lastFiredAfterWrite(august, 20, early); !got.Time.Equal(august.Time) {
			t.Fatalf("got %v, want August unchanged", got)
		}
	})
}

func TestNextScheduledDateSkipsHandledMonth(t *testing.T) {
	now := time.Date(2026, 9, 29, 12, 0, 0, 0, time.UTC)
	handled := sql.NullTime{Time: time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC), Valid: true}
	got := nextScheduledDate(29, handled, now)
	want := time.Date(2026, 10, 29, 0, 0, 0, 0, time.UTC)
	if !got.Equal(want) {
		t.Fatalf("got %v, want %v", got, want)
	}
}

func TestValidate_TargetDateRejectsPastUnlessUnchanged(t *testing.T) {
	today := time.Date(2026, 10, 16, 0, 0, 0, 0, time.UTC)
	name, past, future := "x", "2026-10-15", "2026-10-16"
	keptPast := sql.NullTime{Time: time.Date(2026, 10, 15, 0, 0, 0, 0, time.UTC), Valid: true}
	s := &Service{}
	problem := func(date string, current sql.NullTime) string {
		_, p, err := s.validate(uuid.Nil, wishFields{Name: &name, TargetDate: &date}, today, allowed{targetDate: current})
		if err != nil {
			t.Fatal(err)
		}
		return p
	}

	if p := problem(past, sql.NullTime{}); p == "" {
		t.Error("new past date accepted")
	}
	if p := problem(future, sql.NullTime{}); p != "" {
		t.Errorf("today: %s", p)
	}
	if p := problem(past, keptPast); p != "" {
		t.Errorf("overdue wish keeping its date: %s", p)
	}
}
