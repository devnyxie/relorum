package payee

import "testing"

func TestLearn(t *testing.T) {
	if r, ok := Learn(45.99, 45.99, 45.99); !ok || r != (Range{43.69, 48.29}) {
		t.Errorf("one price = %+v %v, want 43.69 to 48.29", r, ok)
	}
	if _, ok := Learn(220, 280, 250); ok {
		t.Error("220 to 280 has no usual amount")
	}
	if _, ok := Learn(0, 0, 0); ok {
		t.Error("nothing to learn from")
	}
}

func TestOverlap(t *testing.T) {
	twenty, dearer, far := &Range{19, 21}, &Range{20.43, 22.58}, &Range{40, 44}
	for _, c := range []struct {
		name string
		a, b *Range
		want bool
	}{{"close prices", twenty, dearer, true}, {"apart", twenty, far, false}, {"everything", nil, far, true}, {"everything, other way", far, nil, true}} {
		if got := Overlap(c.a, c.b); got != c.want {
			t.Errorf("%s = %v, want %v", c.name, got, c.want)
		}
	}
}
