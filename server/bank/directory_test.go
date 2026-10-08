package bank

import (
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"
)

func stubDirectory(t *testing.T, lists map[string][]ASPSP, failing map[string]bool) *EnableBankingClient {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		country := r.URL.Query().Get("country")
		if failing[country] {
			http.Error(w, "upstream down", http.StatusBadGateway)
			return
		}
		json.NewEncoder(w).Encode(listASPSPsResponse{ASPSPs: lists[country]})
	}))
	t.Cleanup(srv.Close)
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	return &EnableBankingClient{AppID: "test", PrivateKey: key, BaseURL: srv.URL, HTTPClient: srv.Client()}
}

func TestASPSPsFor(t *testing.T) {
	revolut := ASPSP{Name: "Revolut", Country: "LT"}
	pko := ASPSP{Name: "PKO Bank Polski", Country: "PL"}
	monzo := ASPSP{Name: "Monzo", Country: "GB"}
	luminor := ASPSP{Name: "Luminor", Country: "LT"}

	cases := []struct {
		name    string
		country string
		lists   map[string][]ASPSP
		failing map[string]bool
		want    []ASPSP
	}{
		{
			name:    "EEA market gets Revolut from its home country",
			country: "PL",
			lists:   map[string][]ASPSP{"PL": {pko}, "LT": {luminor, revolut}},
			want:    []ASPSP{pko, revolut},
		},
		{
			name:    "UK is served by a different Revolut entity",
			country: "GB",
			lists:   map[string][]ASPSP{"GB": {monzo}, "LT": {revolut}},
			want:    []ASPSP{monzo},
		},
		{
			name:    "home market lists it once",
			country: "LT",
			lists:   map[string][]ASPSP{"LT": {luminor, revolut}},
			want:    []ASPSP{luminor, revolut},
		},
		{
			name:    "a market that already lists it is left alone",
			country: "PL",
			lists:   map[string][]ASPSP{"PL": {pko, {Name: "Revolut", Country: "PL"}}, "LT": {revolut}},
			want:    []ASPSP{pko, {Name: "Revolut", Country: "PL"}},
		},
		{
			name:    "never invented when its home market doesn't list it",
			country: "PL",
			lists:   map[string][]ASPSP{"PL": {pko}, "LT": {luminor}},
			want:    []ASPSP{pko},
		},
		{
			name:    "home market failure still returns the local list",
			country: "PL",
			lists:   map[string][]ASPSP{"PL": {pko}},
			failing: map[string]bool{"LT": true},
			want:    []ASPSP{pko},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := stubDirectory(t, tc.lists, tc.failing).ASPSPsFor(tc.country)
			if err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(got, tc.want) {
				t.Errorf("got %v, want %v", got, tc.want)
			}
		})
	}
}

func TestASPSPsForLocalFailure(t *testing.T) {
	_, err := stubDirectory(t, nil, map[string]bool{"PL": true}).ASPSPsFor("PL")
	if err == nil {
		t.Fatal("expected the market's own list failing to fail the lookup")
	}
}
