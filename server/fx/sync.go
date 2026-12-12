package fx

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"time"
)

// Rates reach back at least this far, so a year of history (and the same
// period last year) converts day by day. Older bank data extends it.
const historyDays = 400

// How far back each run re-reads, to catch late publications, missed runs
// and providers correcting a published rate.
const refetchDays = 10

// How far back an older transaction looks for a rate: the longest a source
// may go stale, so the first day of history still has one.
const lookbackDays = 14

type dateRange struct{ from, to time.Time }

// Sync fetches what's missing or recent from every source and rebuilds
// fx_daily for the days that changed. One instance at a time: others skip.
func (s *Service) Sync(ctx context.Context) error {
	conn, err := s.DB.Conn(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()
	var locked bool
	if err := conn.QueryRowContext(ctx, `SELECT pg_try_advisory_lock(hashtextextended('fx_sync', 0))`).Scan(&locked); err != nil {
		return err
	}
	if !locked {
		return nil
	}
	defer conn.ExecContext(context.Background(), `SELECT pg_advisory_unlock(hashtextextended('fx_sync', 0))`)

	today := latestDate(s.now())
	// Providers reject days past their own today, and both publish in CET.
	published := dateOf(s.now().In(cet))
	need, err := s.requiredFrom(ctx, today)
	if err != nil {
		return err
	}
	sources, err := s.loadSources(ctx)
	if err != nil {
		return err
	}
	known, err := s.knownCurrencies(ctx)
	if err != nil {
		return err
	}

	rebuildFrom := today.AddDate(0, 0, -1)
	for _, p := range s.providers {
		src, ok := sources[p.sourceID()]
		if !ok {
			continue
		}
		ranges, err := s.fetchRanges(ctx, src, need, published)
		if err != nil {
			return err
		}
		var obs []observation
		var fetchErr error
		for _, rg := range ranges {
			if rg.from.After(rg.to) {
				continue
			}
			got, err := p.fetch(ctx, rg.from, rg.to)
			if err != nil {
				fetchErr = err
				break
			}
			obs = append(obs, got...)
		}
		changed, err := s.upsert(ctx, usable(obs, known))
		if err != nil {
			return err
		}
		if changed != nil && changed.Before(rebuildFrom) {
			rebuildFrom = *changed
		}
		s.recordStatus(ctx, src.id, fetchErr)
	}

	var firstDay sql.NullTime
	if err := s.DB.QueryRowContext(ctx, `SELECT min(day) FROM fx_daily`).Scan(&firstDay); err != nil {
		return err
	}
	if !firstDay.Valid || firstDay.Time.After(need) {
		rebuildFrom = need
	}
	// One day ahead: the next day starts somewhere before the next run, and
	// its row only repeats the latest rate, as a weekend's does.
	return s.rebuild(ctx, rebuildFrom, today.AddDate(0, 0, 1))
}

// requiredFrom is the first day rates must cover: a full history window,
// or earlier when a user's bank data goes back further.
func (s *Service) requiredFrom(ctx context.Context, today time.Time) (time.Time, error) {
	need := today.AddDate(0, 0, -historyDays)
	var oldest sql.NullTime
	err := s.DB.QueryRowContext(ctx,
		`SELECT least((SELECT min(booking_date) FROM bank_transactions),
		              (SELECT min(reference_date) FROM bank_account_balances))`,
	).Scan(&oldest)
	if err != nil {
		return time.Time{}, err
	}
	if oldest.Valid && oldest.Time.Before(need) {
		need = dateOf(oldest.Time)
	}
	return need.AddDate(0, 0, -lookbackDays), nil
}

func (s *Service) fetchRanges(ctx context.Context, src source, need, today time.Time) ([]dateRange, error) {
	rows, err := s.DB.QueryContext(ctx,
		`SELECT DISTINCT effective_date FROM fx_observations
		 WHERE source_id = $1 AND effective_date BETWEEN $2 AND $3 ORDER BY 1`,
		src.id, need, today,
	)
	if err != nil {
		return nil, err
	}
	var stored []time.Time
	for rows.Next() {
		var day time.Time
		if err := rows.Scan(&day); err != nil {
			rows.Close()
			return nil, err
		}
		stored = append(stored, dateOf(day))
	}
	if err := rows.Close(); err != nil {
		return nil, err
	}
	return planRanges(src, need, today, stored), nil
}

// planRanges is every hole in a source's stored days (sorted) since need,
// plus at least the refetch window. Holes come from downtime longer than
// that window; one shorter than the source's own staleness is a holiday or a
// weekly table, not missing history.
func planRanges(src source, need, today time.Time, stored []time.Time) []dateRange {
	var ranges []dateRange
	from := need
	for _, day := range stored {
		if daysBetween(from, day) > src.maxStaleDays {
			ranges = append(ranges, dateRange{from, day.AddDate(0, 0, -1)})
		}
		from = day.AddDate(0, 0, 1)
	}
	if recent := today.AddDate(0, 0, -refetchDays); recent.Before(from) {
		from = recent
		if from.Before(need) {
			from = need
		}
	}
	if n := len(ranges); n > 0 && !ranges[n-1].to.Before(from.AddDate(0, 0, -1)) {
		ranges[n-1].to = today
		return ranges
	}
	return append(ranges, dateRange{from, today})
}

// usable keeps rates between currencies the app knows, dropping what a
// provider lists but nobody holds (NBP's XDR, a new ISO code).
func usable(obs []observation, known map[string]bool) []observation {
	out := obs[:0]
	for _, o := range obs {
		if known[o.base] && known[o.quote] && o.base != o.quote && o.rate.IsPositive() {
			out = append(out, o)
		}
	}
	return out
}

const upsertBatch = 2000

// upsert stores observations as published and returns the earliest date
// whose rate is new or changed.
func (s *Service) upsert(ctx context.Context, obs []observation) (*time.Time, error) {
	var earliest *time.Time
	for start := 0; start < len(obs); start += upsertBatch {
		batch := obs[start:min(start+upsertBatch, len(obs))]
		sources := make([]string, len(batch))
		bases := make([]string, len(batch))
		quotes := make([]string, len(batch))
		dates := make([]string, len(batch))
		rates := make([]string, len(batch))
		for i, o := range batch {
			sources[i], bases[i], quotes[i] = o.source, o.base, o.quote
			dates[i], rates[i] = o.date.Format(dateLayout), o.rate.String()
		}
		rows, err := s.DB.QueryContext(ctx,
			`INSERT INTO fx_observations (source_id, base, quote, effective_date, rate)
			 SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::date[], $5::numeric[])
			 ON CONFLICT (source_id, base, quote, effective_date) DO UPDATE
			   SET rate = EXCLUDED.rate, fetched_at = now()
			   WHERE fx_observations.rate <> EXCLUDED.rate
			 RETURNING effective_date`,
			sources, bases, quotes, dates, rates,
		)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var d time.Time
			if err := rows.Scan(&d); err != nil {
				rows.Close()
				return nil, err
			}
			if earliest == nil || d.Before(*earliest) {
				d := dateOf(d)
				earliest = &d
			}
		}
		if err := rows.Close(); err != nil {
			return nil, err
		}
	}
	return earliest, nil
}

func (s *Service) recordStatus(ctx context.Context, sourceID string, fetchErr error) {
	var err error
	if fetchErr == nil {
		_, err = s.DB.ExecContext(ctx, `UPDATE fx_sources SET last_success_at = now() WHERE id = $1`, sourceID)
	} else {
		log.Printf("fx sync: %s: %v", sourceID, fetchErr)
		_, err = s.DB.ExecContext(ctx, `UPDATE fx_sources SET last_error = $2, last_error_at = now() WHERE id = $1`, sourceID, fetchErr.Error())
	}
	if err != nil {
		log.Printf("fx sync: recording %s status: %v", sourceID, err)
	}
}

// rebuild re-resolves fx_daily for [from, to] from the observations.
func (s *Service) rebuild(ctx context.Context, from, to time.Time) error {
	sources, err := s.loadSources(ctx)
	if err != nil {
		return err
	}
	list := make([]source, 0, len(sources))
	for _, src := range sources {
		list = append(list, src)
	}
	// As-of reaches back up to the longest staleness, and an NBP table B
	// borrows table A's EUR/PLN from up to a week before that.
	lookFrom := from.AddDate(0, 0, -(lookbackDays + nbpCrossLookbackDays + 1))
	rows, err := s.DB.QueryContext(ctx,
		`SELECT source_id, base, quote, effective_date, rate FROM fx_observations
		 WHERE effective_date <= $2 AND (effective_date >= $1 OR source_id = 'fixed')`,
		lookFrom, to,
	)
	if err != nil {
		return err
	}
	var obs []observation
	for rows.Next() {
		var o observation
		if err := rows.Scan(&o.source, &o.base, &o.quote, &o.date, &o.rate); err != nil {
			rows.Close()
			return err
		}
		o.date = dateOf(o.date)
		obs = append(obs, o)
	}
	if err := rows.Close(); err != nil {
		return err
	}
	daily := resolve(list, obs, from, to)

	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `DELETE FROM fx_daily WHERE day BETWEEN $1 AND $2`, from, to); err != nil {
		return err
	}
	for start := 0; start < len(daily); start += upsertBatch {
		batch := daily[start:min(start+upsertBatch, len(daily))]
		days := make([]string, len(batch))
		currencies := make([]string, len(batch))
		rates := make([]string, len(batch))
		srcs := make([]string, len(batch))
		observed := make([]string, len(batch))
		for i, d := range batch {
			days[i], currencies[i] = d.day.Format(dateLayout), d.currency
			rates[i], srcs[i], observed[i] = d.perEUR.String(), d.source, d.observedOn.Format(dateLayout)
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO fx_daily (day, currency, per_eur, source_id, observed_on)
			 SELECT * FROM unnest($1::date[], $2::text[], $3::numeric[], $4::text[], $5::date[])`,
			days, currencies, rates, srcs, observed,
		); err != nil {
			return fmt.Errorf("writing fx_daily: %w", err)
		}
	}
	return tx.Commit()
}

func (s *Service) loadSources(ctx context.Context) (map[string]source, error) {
	rows, err := s.DB.QueryContext(ctx, `SELECT id, priority, max_staleness_days FROM fx_sources`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]source{}
	for rows.Next() {
		var src source
		var stale sql.NullInt32
		if err := rows.Scan(&src.id, &src.priority, &stale); err != nil {
			return nil, err
		}
		src.maxStaleDays, src.neverStale = int(stale.Int32), !stale.Valid
		out[src.id] = src
	}
	return out, rows.Err()
}

func (s *Service) knownCurrencies(ctx context.Context) (map[string]bool, error) {
	rows, err := s.DB.QueryContext(ctx, `SELECT code FROM currencies`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]bool{}
	for rows.Next() {
		var code string
		if err := rows.Scan(&code); err != nil {
			return nil, err
		}
		out[code] = true
	}
	return out, rows.Err()
}
