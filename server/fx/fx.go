// Package fx keeps daily reference exchange rates and converts money
// between currencies with them. Rates come from official sources as
// published (fx_observations), resolve to one rate per currency per
// calendar day against EUR (fx_daily), and every conversion reads that -
// in SQL through fx_rate(from, to, day), in Go through Service.Rate.
// Nothing converted is ever stored, so a correction or a backfill fixes
// every figure at once.
package fx

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"net/http"
	"os"
	"time"
	_ "time/tzdata"

	"github.com/shopspring/decimal"
)

type Service struct {
	DB        *sql.DB
	providers []provider
	now       func() time.Time
}

func NewService(db *sql.DB) *Service {
	client := &http.Client{Timeout: 15 * time.Second}
	return &Service{
		DB: db,
		providers: []provider{
			ecb{baseURL: "https://data-api.ecb.europa.eu", client: client},
			nbp{table: "A", baseURL: "https://api.nbp.pl", client: client},
			nbp{table: "B", baseURL: "https://api.nbp.pl", client: client},
		},
		now: time.Now,
	}
}

var ErrNoRate = errors.New("fx: no rate for that day")

type Rate struct {
	Value decimal.Decimal
	// ObservedOn is the publication the rate comes from (the older side of
	// a cross), on or before the requested day.
	ObservedOn time.Time
	// Source is the weaker of the two sources a cross rate rests on.
	Source string
	// Estimated: the day is past the last known rate, so the latest one
	// stands in (forecasts, upcoming bills).
	Estimated bool
}

const ratePlaces = 16

// Rate is how many units of to one unit of from is worth on day.
func (s *Service) Rate(ctx context.Context, from, to string, day time.Time) (Rate, error) {
	day = dateOf(day)
	if from == to {
		return Rate{Value: decimal.NewFromInt(1), ObservedOn: day}, nil
	}
	var last sql.NullTime
	if err := s.DB.QueryRowContext(ctx, `SELECT max(day) FROM fx_daily`).Scan(&last); err != nil {
		return Rate{}, err
	}
	if !last.Valid {
		return Rate{}, ErrNoRate
	}
	estimated := day.After(last.Time)
	if estimated {
		day = last.Time
	}
	var fromPer, toPer decimal.Decimal
	var fromObs, toObs time.Time
	var source string
	err := s.DB.QueryRowContext(ctx,
		`SELECT f.per_eur, t.per_eur, f.observed_on, t.observed_on,
		        CASE WHEN fs.priority >= ts.priority THEN f.source_id ELSE t.source_id END
		 FROM fx_daily f
		 JOIN fx_daily t ON t.day = f.day AND t.currency = $3
		 JOIN fx_sources fs ON fs.id = f.source_id
		 JOIN fx_sources ts ON ts.id = t.source_id
		 WHERE f.day = $1 AND f.currency = $2`,
		day, from, to,
	).Scan(&fromPer, &toPer, &fromObs, &toObs, &source)
	if errors.Is(err, sql.ErrNoRows) {
		return Rate{}, ErrNoRate
	}
	if err != nil {
		return Rate{}, err
	}
	observed := fromObs
	if toObs.Before(observed) {
		observed = toObs
	}
	return Rate{Value: toPer.DivRound(fromPer, ratePlaces), ObservedOn: observed, Source: source, Estimated: estimated}, nil
}

type Converted struct {
	Amount   decimal.Decimal
	Currency string
	Rate     Rate
}

// Convert rounds once, to the target currency's minor units.
func (s *Service) Convert(ctx context.Context, amount decimal.Decimal, from, to string, day time.Time) (Converted, error) {
	rate, err := s.Rate(ctx, from, to, day)
	if err != nil {
		return Converted{}, err
	}
	var minor int32
	if err := s.DB.QueryRowContext(ctx, `SELECT minor_units FROM currencies WHERE code = $1`, to).Scan(&minor); err != nil {
		return Converted{}, err
	}
	return Converted{Amount: amount.Mul(rate.Value).Round(minor), Currency: to, Rate: rate}, nil
}

// Start keeps rates current: a sync now (which also backfills), then at
// each of syncTimes.
func (s *Service) Start(ctx context.Context) {
	if os.Getenv("FX_SYNC") == "off" {
		return
	}
	go func() {
		for {
			if err := s.Sync(ctx); err != nil {
				log.Println("fx sync:", err)
			}
			timer := time.NewTimer(time.Until(nextSync(s.now())))
			select {
			case <-ctx.Done():
				timer.Stop()
				return
			case <-timer.C:
			}
		}
	}()
}

// Warsaw wall-clock times to sync, as minutes past midnight: after NBP
// table A (around midday), after the ECB (16:00 CET), and a retry for a
// late or failed source. Each run re-reads recent days, so a miss heals on
// the next one.
var syncTimes = []int{12*60 + 30, 16*60 + 30, 18 * 60}

func nextSync(now time.Time) time.Time {
	local := now.In(cet)
	for day := 0; day < 2; day++ {
		y, m, d := local.AddDate(0, 0, day).Date()
		for _, minutes := range syncTimes {
			at := time.Date(y, m, d, minutes/60, minutes%60, 0, 0, cet)
			if at.After(now) {
				return at
			}
		}
	}
	panic("unreachable: a sync time always falls within two days")
}

// latestDate is the latest calendar date anywhere on Earth (UTC+14), so
// every user's "today" has a row - an as-of row, never a guess at a rate
// not yet published.
func latestDate(now time.Time) time.Time {
	return dateOf(now.In(time.FixedZone("UTC+14", 14*3600)))
}

var cet = mustLoadLocation("Europe/Warsaw")

func mustLoadLocation(name string) *time.Location {
	loc, err := time.LoadLocation(name)
	if err != nil {
		panic(err)
	}
	return loc
}

func dateOf(t time.Time) time.Time {
	y, m, d := t.Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}
