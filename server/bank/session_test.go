package bank

import (
	"encoding/json"
	"testing"
)

func TestSessionKeepsAccountsAsSent(t *testing.T) {
	body := `{"session_id":"s1","accounts":[{"uid":"a1","currency":"PLN","extra":{"x":1}}],"access":{"valid_until":"2027-01-01T00:00:00Z"}}`
	var s Session
	if err := json.Unmarshal([]byte(body), &s); err != nil {
		t.Fatal(err)
	}
	if s.SessionID != "s1" || len(s.Accounts) != 1 || s.Accounts[0].UID != "a1" {
		t.Fatalf("decoded %+v", s)
	}
	if len(s.AccountsRaw) != 1 || string(s.AccountsRaw[0]) != `{"uid":"a1","currency":"PLN","extra":{"x":1}}` {
		t.Fatalf("raw accounts %q", s.AccountsRaw)
	}
}
