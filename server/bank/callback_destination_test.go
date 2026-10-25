package bank

import "testing"

func TestCallbackDestination(t *testing.T) {
	cases := []struct{ returnTo, result, want string }{
		{"", "connected", "/settings/bank?bank=connected"},
		{"/setup/bank", "connected", "/setup/bank?bank=connected"},
		{"/setup/bank?from=x", "denied", "/setup/bank?bank=denied&from=x"},
		{"https://evil.example/x", "error", "/settings/bank?bank=error"},
		{"//evil.example", "connected", "/settings/bank?bank=connected"},
	}
	for _, tc := range cases {
		if got := callbackDestination(tc.returnTo, tc.result); got != tc.want {
			t.Errorf("callbackDestination(%q, %q) = %q, want %q", tc.returnTo, tc.result, got, tc.want)
		}
	}
}
