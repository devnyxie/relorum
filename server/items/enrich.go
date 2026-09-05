package items

import (
	"database/sql"
	"fmt"
	"math"
	"sort"
	"time"

	"github.com/google/uuid"
)

// maxGapSamples bounds the bank-linked live-average window (EnrichItems) to
// the last 6 matched-transaction dates (5 gaps) - a real change in usage
// rate surfaces within a few transactions instead of being diluted by a
// year of history.
const maxGapSamples = 6

// maxItemBankHistory caps how many matched bank transactions are returned
// as an item's history.
const maxItemBankHistory = 12

// amountVariesThreshold mirrors payment_series_api.go's constant of the
// same name and value - the two packages can't share it directly without a
// larger refactor (see the architecture review's Candidate C), so this is a
// deliberate, matching duplicate rather than an oversight.
const amountVariesThreshold = 0.01

// --- JSON response shape -----------------------------------------------
//
// Field names here are camelCase, not this codebase's usual snake_case,
// because they must match lib/jinsei.ts's Item type exactly - preserving
// that shape is what keeps existing frontend components (calendar views,
// dashboard, insights) working unchanged. Both CadenceRow and StockRow feed
// into this one unified shape, since the frontend's Item type doesn't
// distinguish between them at all.

type HistoryEvent struct {
	ID    uuid.UUID `json:"id"`
	Date  string    `json:"date"`
	Kind  string    `json:"kind"`
	Price *float64  `json:"price,omitempty"`
	Notes *string   `json:"notes,omitempty"`
}

type Item struct {
	ID              uuid.UUID `json:"id"`
	Name            string    `json:"name"`
	Type            string    `json:"type"`
	Category        string    `json:"category"`
	AvgIntervalDays int       `json:"avgIntervalDays"`
	LastLogged      string    `json:"lastLogged"`
	PredictedNext   string    `json:"predictedNext"`
	// Only set for consumable/durable items with a real stored range - nil
	// for subscription/obligation (fixed cadence, no range at all) and for
	// bank-linked items (EnrichItems has no sane way to derive a min/max
	// band from a single averaged number). The frontend gates gauge
	// rendering on presence of both fields, not on item type.
	IntervalMinDays *int `json:"intervalMinDays,omitempty"`
	IntervalMaxDays *int `json:"intervalMaxDays,omitempty"`
	// Real current stock quantity, derived from item_events: count(kind=
	// 'purchase') - count(the type's cycle kind) - count('adjustment'),
	// floored at 0. Always 0 for subscription/obligation and for
	// bank-linked items.
	StockCount int     `json:"stockCount"`
	Notes      *string `json:"notes,omitempty"`
	// A stable, explicitly-set price, separate from item_events' sparse
	// per-log prices.
	Price   *float64       `json:"price,omitempty"`
	History []HistoryEvent `json:"history"`
	// The frontend uses BankLinked to disable manual logging and show a
	// "tracked from bank" indicator, and BankLink to show/manage the one
	// linked payment_series (an item links to at most one series).
	BankLinked bool      `json:"bankLinked"`
	BankLink   *BankLink `json:"bankLink,omitempty"`
}

// BankLink describes the one payment_series an item is tracked from -
// display fields only, not the matching identity itself.
type BankLink struct {
	SeriesID     uuid.UUID `json:"seriesId"`
	DisplayName  string    `json:"displayName"`
	Currency     string    `json:"currency"`
	AmountMean   float64   `json:"amountMean"`
	AmountVaries bool      `json:"amountVaries"`
	// Unexported: the series' own cadence/recency, used only inside
	// EnrichItems as the second tier of the avgIntervalDays/lastLogged
	// fallback (fewer than 2 matched transactions yet). Never serialized.
	avgIntervalDays sql.NullFloat64
	lastSeen        time.Time
}

// RawRow is a tracked_items row left-joined against both of its possible
// 1:1 subtype tables - used only by the list/enrich read path (LoadItemsForUser/
// LoadSingleItem), which genuinely needs to handle both groups together in
// one batch. At most one side is ever populated for a given row: cadence*
// for a non-bank-linked subscription/obligation, stock* for a non-bank-
// linked consumable/durable, neither for a bank-linked row of any type
// (EnrichItems derives its interval/dates live from the linked series
// instead). Mutation paths use the narrower, type-safe CadenceRow/StockRow
// instead - this type exists only because a heterogeneous list of items
// can't know each row's shape until it looks at Type.
type RawRow struct {
	Core
	Type string

	CadenceIntervalDays  sql.NullInt64
	CadenceLastLogged    sql.NullTime
	CadencePredictedNext sql.NullTime

	StockMinDays       sql.NullInt64
	StockMaxDays       sql.NullInt64
	StockLastLogged    sql.NullTime
	StockPredictedNext sql.NullTime
}

// TrackedColumns is the FROM/JOIN clause + column list shared by every
// query that loads a full tracked_items row - centralized so the two
// subtype joins are never accidentally added to one read path and
// forgotten in another.
const TrackedColumns = `
	SELECT ti.id, ti.name, ti.type, ti.category, ti.notes, ti.price, ti.series_id,
	       ti.cadence_interval_days, ti.cadence_last_logged, ti.cadence_predicted_next,
	       ti.interval_min_days, ti.interval_max_days, ti.stock_last_logged, ti.stock_predicted_next
	FROM tracked_items_full ti`

func ScanRow(scan func(dest ...any) error) (RawRow, error) {
	var r RawRow
	err := scan(
		&r.ID, &r.Name, &r.Type, &r.Category, &r.Notes, &r.Price, &r.SeriesID,
		&r.CadenceIntervalDays, &r.CadenceLastLogged, &r.CadencePredictedNext,
		&r.StockMinDays, &r.StockMaxDays, &r.StockLastLogged, &r.StockPredictedNext,
	)
	return r, err
}

// seriesMatchedTxn is one bank_transactions row already known to belong to
// a given payment_series (via its series_id column, assigned once at sync
// time - see server/payment_series.go).
type seriesMatchedTxn struct {
	id          uuid.UUID
	bookingDate sql.NullTime
	amount      float64
}

// averageGapDays returns the average gap in days between consecutive dates
// in a newest-first slice, using at most maxGapSamples dates. Callers must
// only call this with at least 2 dates.
func averageGapDays(datesDesc []time.Time) int {
	n := len(datesDesc)
	if n > maxGapSamples {
		n = maxGapSamples
	}
	total := 0
	for i := 0; i < n-1; i++ {
		total += int(datesDesc[i].Sub(datesDesc[i+1]).Hours() / 24)
	}
	avg := total / (n - 1)
	if avg < 1 {
		// Guards a same-day duplicate log collapsing the interval to 0,
		// which would otherwise make predictedNext == lastLogged forever.
		avg = 1
	}
	return avg
}

// EnrichItems turns raw tracked_items rows into the API response shape,
// computing avgIntervalDays/lastLogged/predictedNext/history from an item's
// linked payment_series for any item with one, falling back to manually-
// logged item_events otherwise. Series transactions are loaded once for the
// whole batch via a single series_id IN (...) query, not per item. today is
// the caller's own already-computed "now" - this package has no dependency
// on the users table at all.
func EnrichItems(q Querier, today time.Time, rows []RawRow) ([]Item, error) {
	if len(rows) == 0 {
		return []Item{}, nil
	}

	itemIDs := make([]uuid.UUID, len(rows))
	itemTypeByID := make(map[uuid.UUID]string, len(rows))
	for i, r := range rows {
		itemIDs[i] = r.ID
		itemTypeByID[r.ID] = r.Type
	}
	placeholders, idArgs := UUIDInClause(1, itemIDs)

	var seriesIDs []uuid.UUID
	for _, r := range rows {
		if r.SeriesID.Valid {
			seriesIDs = append(seriesIDs, r.SeriesID.UUID)
		}
	}

	linkInfoBySeries := map[uuid.UUID]BankLink{}
	txnsBySeries := map[uuid.UUID][]seriesMatchedTxn{}
	if len(seriesIDs) > 0 {
		seriesPlaceholders, seriesArgs := UUIDInClause(1, seriesIDs)

		metaRows, err := q.Query(
			fmt.Sprintf(
				`SELECT id, currency, amount_mean, amount_stddev, avg_interval_days, last_seen, resolved_name
				 FROM payment_series_resolved WHERE id IN (%s)`, seriesPlaceholders),
			seriesArgs...,
		)
		if err != nil {
			return nil, err
		}
		for metaRows.Next() {
			var link BankLink
			var amountStddev float64
			if err := metaRows.Scan(
				&link.SeriesID, &link.Currency, &link.AmountMean, &amountStddev,
				&link.avgIntervalDays, &link.lastSeen, &link.DisplayName,
			); err != nil {
				metaRows.Close()
				return nil, err
			}
			if link.AmountMean != 0 {
				link.AmountVaries = amountStddev/link.AmountMean > amountVariesThreshold
			}
			link.lastSeen = link.lastSeen.UTC()
			linkInfoBySeries[link.SeriesID] = link
		}
		metaRows.Close()

		txnRows, err := q.Query(
			fmt.Sprintf(`SELECT id, series_id, booking_date, amount FROM bank_transactions WHERE series_id IN (%s)`, seriesPlaceholders),
			seriesArgs...,
		)
		if err != nil {
			return nil, err
		}
		for txnRows.Next() {
			var seriesID uuid.UUID
			var t seriesMatchedTxn
			if err := txnRows.Scan(&t.id, &seriesID, &t.bookingDate, &t.amount); err != nil {
				txnRows.Close()
				return nil, err
			}
			txnsBySeries[seriesID] = append(txnsBySeries[seriesID], t)
		}
		txnRows.Close()
	}

	// created_at DESC is a tiebreaker, not the primary sort: several events
	// can legitimately share an occurred_at date, and without a secondary
	// key their relative order is undefined.
	eventRows, err := q.Query(
		fmt.Sprintf(`SELECT item_id, id, occurred_at, kind, price, notes FROM item_events WHERE item_id IN (%s) ORDER BY occurred_at DESC, created_at DESC`, placeholders),
		idArgs...,
	)
	if err != nil {
		return nil, err
	}
	eventsByItem := map[uuid.UUID][]HistoryEvent{}
	purchaseCountByItem := map[uuid.UUID]int{}
	cycleCountByItem := map[uuid.UUID]int{}
	adjustmentCountByItem := map[uuid.UUID]int{}
	for eventRows.Next() {
		var itemID, eventID uuid.UUID
		var occurredAt time.Time
		var kind string
		var price sql.NullFloat64
		var notes sql.NullString
		if err := eventRows.Scan(&itemID, &eventID, &occurredAt, &kind, &price, &notes); err != nil {
			continue
		}
		occurredAt = occurredAt.UTC()
		he := HistoryEvent{ID: eventID, Date: occurredAt.Format("2006-01-02"), Kind: kind}
		if price.Valid {
			p := price.Float64
			he.Price = &p
		}
		he.Notes = NullStringPtr(notes)
		eventsByItem[itemID] = append(eventsByItem[itemID], he)
		switch kind {
		case "purchase":
			purchaseCountByItem[itemID]++
		case "adjustment":
			adjustmentCountByItem[itemID]++
		case EventKindForType(itemTypeByID[itemID]):
			cycleCountByItem[itemID]++
		}
	}
	eventRows.Close()

	result := make([]Item, 0, len(rows))
	for _, r := range rows {
		out := Item{
			ID:       r.ID,
			Name:     r.Name,
			Type:     r.Type,
			Category: r.Category,
			Notes:    NullStringPtr(r.Notes),
			Price:    NullFloatPtr(r.Price),
		}

		out.BankLinked = r.SeriesID.Valid
		if r.SeriesID.Valid {
			if link, ok := linkInfoBySeries[r.SeriesID.UUID]; ok {
				linkCopy := link
				out.BankLink = &linkCopy
				// A bank-linked item's real price is the series' own live
				// amount_mean, not tracked_items.price - that column is
				// either a snapshot frozen at track-time or, for an item
				// linked after the fact, never touched at all, so it can
				// silently diverge from what's actually being charged.
				amountMean := link.AmountMean
				out.Price = &amountMean
			}

			matched := txnsBySeries[r.SeriesID.UUID]
			sort.Slice(matched, func(i, j int) bool {
				di, dj := matched[i].bookingDate, matched[j].bookingDate
				if !di.Valid {
					return false
				}
				if !dj.Valid {
					return true
				}
				return di.Time.After(dj.Time)
			})
			var dates []time.Time
			history := make([]HistoryEvent, 0, maxItemBankHistory)
			for _, t := range matched {
				if !t.bookingDate.Valid {
					continue
				}
				d := t.bookingDate.Time.UTC()
				dates = append(dates, d)
				if len(history) < maxItemBankHistory {
					amount := t.amount
					history = append(history, HistoryEvent{
						ID: t.id, Date: d.Format("2006-01-02"), Kind: "payment", Price: &amount,
					})
				}
			}
			// Three-tier derivation of AvgIntervalDays/LastLogged, all from
			// live series/transaction data - a bank-linked row's own
			// stored columns are always NULL precisely so there's nothing
			// stale to fall back to here by accident.
			var lastLogged time.Time
			switch {
			case len(dates) >= 2:
				// Tier 1: enough real matched transactions to measure the
				// actual gap ourselves.
				out.AvgIntervalDays = averageGapDays(dates)
				lastLogged = dates[0]
			case linkInfoBySeries[r.SeriesID.UUID].avgIntervalDays.Valid:
				// Tier 2: fewer than 2 matches on this item's history yet,
				// but the series itself already knows its own cadence.
				out.AvgIntervalDays = int(math.Round(linkInfoBySeries[r.SeriesID.UUID].avgIntervalDays.Float64))
				if len(dates) > 0 {
					lastLogged = dates[0]
				} else {
					lastLogged = linkInfoBySeries[r.SeriesID.UUID].lastSeen
				}
			default:
				// Tier 3: brand-new series, no cadence signal anywhere yet.
				out.AvgIntervalDays = 30
				if len(dates) > 0 {
					lastLogged = dates[0]
				} else {
					lastLogged = linkInfoBySeries[r.SeriesID.UUID].lastSeen
				}
			}
			if out.AvgIntervalDays < 1 {
				out.AvgIntervalDays = 1
			}
			out.LastLogged = lastLogged.Format("2006-01-02")
			// Unlike a raw AddDate, RollForward guarantees this is never
			// in the past.
			out.PredictedNext = RollForward(
				lastLogged.AddDate(0, 0, out.AvgIntervalDays), out.AvgIntervalDays, today,
			).Format("2006-01-02")
			out.History = history
			result = append(result, out)
			continue
		}

		// Non-bank-linked: exactly one of the two subtype joins has a row,
		// chosen by type - never both, never neither.
		if IsStockType(r.Type) {
			minDays := int(r.StockMinDays.Int64)
			maxDays := int(r.StockMaxDays.Int64)
			out.AvgIntervalDays = stockMidpoint(minDays, maxDays)
			out.IntervalMinDays = &minDays
			out.IntervalMaxDays = &maxDays
			out.LastLogged = r.StockLastLogged.Time.UTC().Format("2006-01-02")
			out.PredictedNext = r.StockPredictedNext.Time.UTC().Format("2006-01-02")
		} else {
			out.AvgIntervalDays = int(r.CadenceIntervalDays.Int64)
			out.LastLogged = r.CadenceLastLogged.Time.UTC().Format("2006-01-02")
			out.PredictedNext = r.CadencePredictedNext.Time.UTC().Format("2006-01-02")
		}
		out.StockCount = purchaseCountByItem[r.ID] - cycleCountByItem[r.ID] - adjustmentCountByItem[r.ID]
		if out.StockCount < 0 {
			out.StockCount = 0
		}
		out.History = eventsByItem[r.ID]
		if out.History == nil {
			out.History = []HistoryEvent{}
		}
		result = append(result, out)
	}

	return result, nil
}

// LoadItemsForUser loads and enriches every item belonging to userID.
func LoadItemsForUser(q Querier, today time.Time, userID uuid.UUID) ([]Item, error) {
	rows, err := q.Query(TrackedColumns+` WHERE ti.user_id=$1 ORDER BY ti.created_at DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var trackedRows []RawRow
	for rows.Next() {
		r, err := ScanRow(rows.Scan)
		if err != nil {
			continue
		}
		trackedRows = append(trackedRows, r)
	}
	return EnrichItems(q, today, trackedRows)
}

// LoadSingleItem loads and enriches one item, scoped to userID.
func LoadSingleItem(q Querier, today time.Time, userID, itemID uuid.UUID) (*Item, error) {
	r, err := ScanRow(
		q.QueryRow(TrackedColumns+` WHERE ti.user_id=$1 AND ti.id=$2`, userID, itemID).Scan,
	)
	if err != nil {
		if err == sql.ErrNoRows {
			return nil, ErrNotFound
		}
		return nil, err
	}
	items, err := EnrichItems(q, today, []RawRow{r})
	if err != nil {
		return nil, err
	}
	if len(items) == 0 {
		return nil, ErrNotFound
	}
	return &items[0], nil
}
