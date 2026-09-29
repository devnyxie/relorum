package balance

import (
	"testing"

	"github.com/google/uuid"
)

func row(signed, after int64) LedgerRow {
	return LedgerRow{ID: uuid.New(), SignedCents: signed, HasBalance: true, AfterCents: after}
}

func idsOf(rows []LedgerRow) []uuid.UUID {
	out := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		out[i] = r.ID
	}
	return out
}

func assertOrder(t *testing.T, got []LedgerRow, want ...LedgerRow) {
	t.Helper()
	if len(got) != len(want) {
		t.Fatalf("got %d rows, want %d", len(got), len(want))
	}
	for i := range want {
		if got[i].ID != want[i].ID {
			t.Fatalf("position %d: got %v, want %v (full order %v)", i, got[i].ID, want[i].ID, idsOf(got))
		}
	}
}

// Real 2026-09-28 data: the salary posted first, Allegro last, so the day
// closes at 11 017,31. Ordering by insertion time picked the salary row
// (11 106,09) as the closing balance.
func TestOrderDay_SalaryThenAllegro(t *testing.T) {
	salary := row(887587, 1110609)
	allegro := row(-8878, 1101731)

	for _, input := range [][]LedgerRow{{allegro, salary}, {salary, allegro}} {
		ordered, certain := OrderDay(input)
		if !certain {
			t.Fatal("chain should resolve")
		}
		assertOrder(t, ordered, salary, allegro)
		if last := ordered[len(ordered)-1]; last.AfterCents != 1101731 {
			t.Fatalf("day closes at %d, want 1101731", last.AfterCents)
		}
	}
}

// Real 2026-09-03 data, five rows, shuffled.
func TestOrderDay_FiveRowDay(t *testing.T) {
	hindus := row(-2531, 1065215)
	zara := row(-8990, 1056225)
	salon := row(-4000, 1052225)
	pharm := row(-12798, 1039427)
	zabka := row(-950, 1038477)

	ordered, certain := OrderDay([]LedgerRow{pharm, zabka, hindus, salon, zara})
	if !certain {
		t.Fatal("chain should resolve")
	}
	assertOrder(t, ordered, hindus, zara, salon, pharm, zabka)
}

func TestOrderDay_SingleRowIsCertain(t *testing.T) {
	only := row(-100, 900)
	ordered, certain := OrderDay([]LedgerRow{only})
	if !certain || len(ordered) != 1 {
		t.Fatalf("certain=%v len=%d", certain, len(ordered))
	}
}

func TestOrderDay_MissingBalanceIsUncertainButDeterministic(t *testing.T) {
	a := row(-100, 900)
	b := LedgerRow{ID: uuid.New(), SignedCents: -50}
	first, certain := OrderDay([]LedgerRow{a, b})
	if certain {
		t.Fatal("a row with no balance can't be placed by the chain")
	}
	second, _ := OrderDay([]LedgerRow{b, a})
	assertOrder(t, second, first...)
}

func TestOrderDay_GapInChainIsUncertain(t *testing.T) {
	a := row(-100, 900)
	c := row(-100, 500) // before = 600, nothing closes at 600
	if _, certain := OrderDay([]LedgerRow{a, c}); certain {
		t.Fatal("a gap must not be reported as certain")
	}
}

func TestOrderDay_TwoPossibleSuccessorsIsUncertain(t *testing.T) {
	first := row(-100, 900)
	x := row(-100, 800) // before 900
	y := row(-200, 700) // before 900
	if _, certain := OrderDay([]LedgerRow{first, x, y}); certain {
		t.Fatal("two rows both following the same balance is ambiguous")
	}
}
