package fx

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func TestParseECB(t *testing.T) {
	body := "KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE\n" +
		"EXR.D.PLN.EUR.SP00.A,D,PLN,EUR,SP00,A,2026-10-16,4.2491\n" +
		"EXR.D.RUB.EUR.SP00.A,D,RUB,EUR,SP00,A,2026-10-16,NaN\n" +
		"EXR.D.RUB.EUR.SP00.A,D,RUB,EUR,SP00,A,2026-10-15,\n"
	got, err := parseECB([]byte(body))
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].base != "EUR" || got[0].quote != "PLN" || got[0].rate.String() != "4.2491" {
		t.Errorf("got %+v, want only EUR/PLN 4.2491 (suspended values skipped)", got)
	}
	if empty, err := parseECB([]byte("")); err != nil || len(empty) != 0 {
		t.Errorf("an empty range is no data, got %v, %v", empty, err)
	}
}

func TestNBPFetch_ChunksAndTreats404AsNoData(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if strings.Contains(r.URL.Path, "/2026-01-01/") {
			http.Error(w, "404 NotFound - Not Found - Brak danych", http.StatusNotFound)
			return
		}
		w.Write([]byte(`[{"table":"A","effectiveDate":"2026-04-06","rates":[{"code":"USD","mid":3.9}]}]`))
	}))
	defer srv.Close()

	p := nbp{table: "A", baseURL: srv.URL, client: srv.Client()}
	got, err := p.fetch(context.Background(), d("2026-01-01"), d("2026-06-30"))
	if err != nil {
		t.Fatal(err)
	}
	// 181 days: 93 + 88.
	if calls.Load() != 2 || len(got) != 1 || got[0].base != "USD" || got[0].quote != "PLN" || got[0].source != "nbp_a" {
		t.Errorf("calls=%d obs=%+v, want two chunks and one USD/PLN observation", calls.Load(), got)
	}
}

func TestNBPFetch_SplitsWhenLimitExceeded(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.Path, "/2026-01-01/2026-01-10/") {
			http.Error(w, "400 BadRequest - Przekroczony limit / Limit exceeded", http.StatusBadRequest)
			return
		}
		w.Write([]byte(`[]`))
	}))
	defer srv.Close()

	p := nbp{table: "B", baseURL: srv.URL, client: srv.Client()}
	if _, err := p.fetch(context.Background(), d("2026-01-01"), d("2026-01-10")); err != nil {
		t.Errorf("a size limit should split the range, got %v", err)
	}
}

func TestNBPFetch_OtherBadRequestIsAnError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "400 BadRequest - Błędny zakres dat / Invalid date range", http.StatusBadRequest)
	}))
	defer srv.Close()

	p := nbp{table: "A", baseURL: srv.URL, client: srv.Client()}
	if _, err := p.fetch(context.Background(), d("2026-01-01"), d("2026-01-02")); err == nil {
		t.Error("an invalid range must surface as an error")
	}
}
