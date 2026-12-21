package balance

import (
	"math"
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestManualHistory(t *testing.T) {
	day := func(d int) time.Time { return time.Date(2026, 12, d, 0, 0, 0, 0, time.UTC) }
	at := func(d, hour int) time.Time { return time.Date(2026, 12, d, hour, 0, 0, 0, time.UTC) }
	id := uuid.New()
	stated := []manualMove{{Date: day(10), Amount: 1000, Entered: at(10, 12)}}
	logged := []manualMove{
		{Date: day(8), Amount: -40, Entered: at(12, 9)},   // before the statement: already in it
		{Date: day(10), Amount: -20, Entered: at(10, 9)},  // same day, entered before it: already in it
		{Date: day(10), Amount: -15, Entered: at(10, 18)}, // same day, entered after: moves it
		{Date: day(14), Amount: 300, Entered: at(14, 9)},
	}
	got := map[int]float64{}
	for _, p := range manualHistory(id, stated, logged) {
		if p.AccountID != id || !p.Stated {
			t.Fatalf("point %+v", p)
		}
		got[p.Date.Day()] = p.Balance
	}
	// The 8th is worked back from the statement: 1000 before the 10th's -20.
	want := map[int]float64{8: 1020, 10: 985, 14: 1285}
	for d, w := range want {
		if math.Abs(got[d]-w) > 0.001 {
			t.Errorf("Dec %d: %.2f, want %.2f", d, got[d], w)
		}
	}
	if len(got) != 3 {
		t.Errorf("got %d points, want 3: %v", len(got), got)
	}
}

func TestAdjustments(t *testing.T) {
	day := func(d int) time.Time { return time.Date(2026, 3, d, 0, 0, 0, 0, time.UTC) }
	at := func(d, h int) time.Time { return time.Date(2026, 3, d, h, 0, 0, 0, time.UTC) }
	stated := []manualMove{
		{Date: day(20), Amount: 900, Entered: at(20, 9)},  // spent 50 in cash, unlogged
		{Date: day(1), Amount: 500, Entered: at(1, 9)},    // opening: no adjustment
		{Date: day(10), Amount: 1500, Entered: at(10, 9)}, // +1000 from an ATM
		{Date: day(20), Amount: 900, Entered: at(20, 10)}, // stated again, no change
		{Date: day(25), Amount: 0, Entered: at(25, 9)},    // paid it all in at the bank
	}
	logged := []manualMove{
		{Date: day(12), Amount: -400, Entered: at(12, 9)}, // logged a cash purchase
		{Date: day(20), Amount: -150, Entered: at(20, 8)}, // logged before the 9:00 statement
	}
	got := adjustments(stated, logged)
	want := []manualMove{
		{Date: day(10), Amount: 1000, Entered: at(10, 9)},
		{Date: day(20), Amount: -50, Entered: at(20, 9)},
		{Date: day(25), Amount: -900, Entered: at(25, 9)},
	}
	if len(got) != len(want) {
		t.Fatalf("got %+v", got)
	}
	for i := range want {
		if !got[i].Date.Equal(want[i].Date) || math.Abs(got[i].Amount-want[i].Amount) > 0.005 {
			t.Errorf("adjustment %d: %s %.2f, want %s %.2f", i, got[i].Date.Format(time.DateOnly), got[i].Amount, want[i].Date.Format(time.DateOnly), want[i].Amount)
		}
	}
}
