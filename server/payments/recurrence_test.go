package payments

import (
	"testing"
	"time"
)

func charges(pairs ...[2]float64) []chargePoint {
	base := time.Date(2026, 9, 30, 0, 0, 0, 0, time.UTC)
	out := make([]chargePoint, len(pairs))
	for i, p := range pairs {
		out[i] = chargePoint{base.AddDate(0, 0, -int(p[0])), p[1]}
	}
	return out
}

func TestClassifyRecurrence(t *testing.T) {
	cases := []struct {
		name    string
		charges []chargePoint
		want    bool
	}{
		{"one charge", charges([2]float64{0, 55}), false},
		{"monthly, seen twice", charges([2]float64{30, 55}, [2]float64{0, 55}), true},
		{"autopay wobbling by grosze", charges([2]float64{25, 138.48}, [2]float64{0, 138.09}), true},
		{"twice in a week", charges([2]float64{6, 4.5}, [2]float64{0, 4.5}), false},
		{"two charges, two prices", charges([2]float64{30, 99.99}, [2]float64{0, 89.99}), false},
		{"price went up once", charges([2]float64{60, 49}, [2]float64{30, 49}, [2]float64{0, 59}), true},
		{"price keeps moving", charges([2]float64{60, 25.99}, [2]float64{30, 28.75}, [2]float64{0, 23.86}), false},
		{"uneven beat", charges([2]float64{60, 12}, [2]float64{57, 12}, [2]float64{0, 12}), false},
		{"order doesn't matter", charges([2]float64{0, 26.99}, [2]float64{58, 26.99}, [2]float64{27, 26.99}), true},
	}
	for _, c := range cases {
		if _, got := classifyRecurrence(c.charges); got != c.want {
			t.Errorf("%s: got %v, want %v", c.name, got, c.want)
		}
	}
}
