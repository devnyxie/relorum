package fx

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/rand/v2"
	"net/http"
	"strings"
	"time"

	"github.com/shopspring/decimal"
)

const dateLayout = "2006-01-02"

// observation is one published rate: 1 base = rate quote on date.
type observation struct {
	source string
	base   string
	quote  string
	date   time.Time
	rate   decimal.Decimal
}

type provider interface {
	sourceID() string
	fetch(ctx context.Context, from, to time.Time) ([]observation, error)
}

// ecb is the ECB's euro reference rates: every currency against EUR, each
// TARGET working day around 16:00 CET.
type ecb struct {
	baseURL string
	client  *http.Client
}

func (ecb) sourceID() string { return "ecb" }

func (p ecb) fetch(ctx context.Context, from, to time.Time) ([]observation, error) {
	url := fmt.Sprintf("%s/service/data/EXR/D..EUR.SP00.A?startPeriod=%s&endPeriod=%s&format=csvdata&detail=dataonly",
		p.baseURL, from.Format(dateLayout), to.Format(dateLayout))
	status, body, err := get(ctx, p.client, url)
	if err != nil {
		return nil, err
	}
	if status == http.StatusNotFound {
		return nil, nil
	}
	if status != http.StatusOK {
		return nil, fmt.Errorf("ecb: HTTP %d", status)
	}
	return parseECB(body)
}

func parseECB(body []byte) ([]observation, error) {
	if len(strings.TrimSpace(string(body))) == 0 {
		return nil, nil
	}
	r := csv.NewReader(strings.NewReader(string(body)))
	header, err := r.Read()
	if err != nil {
		return nil, fmt.Errorf("ecb: reading header: %w", err)
	}
	col := map[string]int{}
	for i, h := range header {
		col[h] = i
	}
	cur, curOK := col["CURRENCY"]
	day, dayOK := col["TIME_PERIOD"]
	val, valOK := col["OBS_VALUE"]
	if !curOK || !dayOK || !valOK {
		return nil, fmt.Errorf("ecb: unexpected header %v", header)
	}
	var out []observation
	for {
		rec, err := r.Read()
		if errors.Is(err, io.EOF) {
			return out, nil
		}
		if err != nil {
			return nil, fmt.Errorf("ecb: %w", err)
		}
		date, err := time.Parse(dateLayout, rec[day])
		if err != nil {
			return nil, fmt.Errorf("ecb: date %q: %w", rec[day], err)
		}
		// A suspended currency (RUB since 2022) has empty or NaN values.
		rate, err := decimal.NewFromString(rec[val])
		if err != nil {
			continue
		}
		out = append(out, observation{source: "ecb", base: "EUR", quote: rec[cur], date: date, rate: rate})
	}
}

// nbp is one of Narodowy Bank Polski's middle-rate tables, every currency
// against PLN: table A daily on Polish working days, table B weekly
// (Wednesdays) with the currencies A leaves out.
type nbp struct {
	table   string // "A" | "B"
	baseURL string
	client  *http.Client
}

// One NBP query may cover at most this many days.
const nbpMaxDays = 93

func (p nbp) sourceID() string { return "nbp_" + strings.ToLower(p.table) }

func (p nbp) fetch(ctx context.Context, from, to time.Time) ([]observation, error) {
	var out []observation
	for start := from; !start.After(to); {
		end := start.AddDate(0, 0, nbpMaxDays-1)
		if end.After(to) {
			end = to
		}
		obs, err := p.fetchRange(ctx, start, end)
		if err != nil {
			return nil, err
		}
		out = append(out, obs...)
		start = end.AddDate(0, 0, 1)
	}
	return out, nil
}

func (p nbp) fetchRange(ctx context.Context, from, to time.Time) ([]observation, error) {
	url := fmt.Sprintf("%s/api/exchangerates/tables/%s/%s/%s/?format=json",
		p.baseURL, p.table, from.Format(dateLayout), to.Format(dateLayout))
	status, body, err := get(ctx, p.client, url)
	if err != nil {
		return nil, err
	}
	switch {
	case status == http.StatusNotFound:
		// NBP's "no table in that range", e.g. a holiday week.
		return nil, nil
	case status == http.StatusBadRequest && strings.Contains(string(body), "Limit") && to.After(from):
		mid := from.AddDate(0, 0, int(to.Sub(from).Hours()/24)/2)
		first, err := p.fetchRange(ctx, from, mid)
		if err != nil {
			return nil, err
		}
		rest, err := p.fetchRange(ctx, mid.AddDate(0, 0, 1), to)
		return append(first, rest...), err
	case status != http.StatusOK:
		return nil, fmt.Errorf("%s: HTTP %d", p.sourceID(), status)
	}
	return parseNBP(p.sourceID(), body)
}

func parseNBP(source string, body []byte) ([]observation, error) {
	var tables []struct {
		EffectiveDate string `json:"effectiveDate"`
		Rates         []struct {
			Code string          `json:"code"`
			Mid  decimal.Decimal `json:"mid"`
		} `json:"rates"`
	}
	if err := json.Unmarshal(body, &tables); err != nil {
		return nil, fmt.Errorf("%s: %w", source, err)
	}
	var out []observation
	for _, t := range tables {
		date, err := time.Parse(dateLayout, t.EffectiveDate)
		if err != nil {
			return nil, fmt.Errorf("%s: date %q: %w", source, t.EffectiveDate, err)
		}
		for _, r := range t.Rates {
			out = append(out, observation{source: source, base: r.Code, quote: "PLN", date: date, rate: r.Mid})
		}
	}
	return out, nil
}

const maxAttempts = 3

// get retries network errors, 429 and 5xx with jittered backoff; any other
// status is the caller's to interpret.
func get(ctx context.Context, client *http.Client, url string) (int, []byte, error) {
	var lastErr error
	for attempt := 0; attempt < maxAttempts; attempt++ {
		if attempt > 0 {
			wait := time.Duration(1<<attempt)*time.Second + time.Duration(rand.Int64N(int64(time.Second)))
			select {
			case <-ctx.Done():
				return 0, nil, ctx.Err()
			case <-time.After(wait):
			}
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
		if err != nil {
			return 0, nil, err
		}
		req.Header.Set("User-Agent", "relorum-fx/1 (+https://relorum.com)")
		res, err := client.Do(req)
		if err != nil {
			lastErr = err
			continue
		}
		body, err := io.ReadAll(io.LimitReader(res.Body, 16<<20))
		res.Body.Close()
		if err != nil {
			lastErr = err
			continue
		}
		if res.StatusCode == http.StatusTooManyRequests || res.StatusCode >= 500 {
			lastErr = fmt.Errorf("HTTP %d from %s", res.StatusCode, req.URL.Host)
			continue
		}
		return res.StatusCode, body, nil
	}
	return 0, nil, lastErr
}
