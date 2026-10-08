package payments

import "testing"

func TestSuggestItemType(t *testing.T) {
	days := func(n float64) *float64 { return &n }
	cases := []struct {
		name         string
		category     string
		interval     *float64
		amountVaries bool
		want         string
	}{
		{"weekly groceries run out", "Groceries", days(7), true, "consumable"},
		{"a pharmacy every month runs out", "Health", days(30), true, "consumable"},
		{"shoes every half year wear out", "Shopping", days(180), false, "durable"},
		{"streaming is a subscription", "Entertainment", days(30), false, "subscription"},
		{"a loan instalment is a bill", "Debt & Loans", days(30), false, "obligation"},
		{"a fixed phone plan is a subscription", "Bills & Subscriptions", days(30), false, "subscription"},
		{"electricity that varies is a bill", "Bills & Subscriptions", days(61), true, "obligation"},
		{"unknown interval and fixed amount", "Other", nil, false, "subscription"},
		{"rent paid as a transfer is a bill", "Transfer", days(30), false, "obligation"},
		{"fuel that varies", "Transport", days(14), true, "obligation"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := SuggestItemType(tc.category, tc.interval, tc.amountVaries); got != tc.want {
				t.Errorf("SuggestItemType(%q, %v, %v) = %q, want %q", tc.category, tc.interval, tc.amountVaries, got, tc.want)
			}
		})
	}
}
