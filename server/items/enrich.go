package items

import (
	"database/sql"
	"fmt"
	"math"
	"sort"
	"time"

	"github.com/devnyxie/relorum/aggregate"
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

// amountVariesThreshold mirrors payments.AmountVariesThreshold - a
// deliberate matching duplicate, not an oversight (this package can't
// import payments without an architecture change).
const amountVariesThreshold = 0.01

// --- JSON response shape -----------------------------------------------
//
// Field names here are camelCase, not this codebase's usual snake_case,
// to match lib/domain.ts's Item type exactly. Both CadenceRow and StockRow
// feed into this one unified shape - the frontend's Item type doesn't
// distinguish between them.

type HistoryEvent struct {
	ID    uuid.UUID `json:"id"`
	Date  string    `json:"date"`
	Kind  string    `json:"kind"`
	Price *float64  `json:"price,omitempty"`
	Notes *string   `json:"notes,omitempty"`
	// Deletable mirrors the same real invariant StockDeleteEvent/
	// CadenceDeleteEvent enforce server-side (see stock.go), computed once
	// here instead of re-derived in the frontend, so the delete affordance
	// can be hidden on the one row that isn't safe to remove instead of
	// letting the user hit an error after clicking it. Always false for
	// bank-linked/binding-derived history (not real item_events rows, so
	// nothing to delete).
	Deletable bool `json:"deletable"`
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
	// for cadence items and bank-linked items (no min/max to derive from a
	// single averaged number). Frontend gates gauge rendering on presence
	// of both fields, not item type.
	IntervalMinDays *int `json:"intervalMinDays,omitempty"`
	IntervalMaxDays *int `json:"intervalMaxDays,omitempty"`
	// Derived stock quantity: count(purchase) - count(cycle kind) -
	// count(adjustment), floored at 0. Always 0 for cadence/bank-linked items.
	StockCount int     `json:"stockCount"`
	Page       *string `json:"page,omitempty"`
	// A stable, explicitly-set price, separate from item_events' sparse
	// per-log prices.
	Price   *float64       `json:"price,omitempty"`
	History []HistoryEvent `json:"history"`
	// The frontend uses BankLinked to disable manual logging and show a
	// "tracked from bank" indicator, and BankLink to show/manage the one
	// linked payment_series (an item links to at most one series).
	BankLinked bool      `json:"bankLinked"`
	BankLink   *BankLink `json:"bankLink,omitempty"`
	// Binding is set instead of BankLink/BankLinked for a category/
	// merchant/keyword-bound item (00012_item_bindings.sql) - a
	// deliberately separate field rather than overloading BankLink, which
	// names one specific series (SeriesID is non-optional there) and has
	// no equivalent for a binding matching a set of transactions. Frontend
	// handling of this field is Phase 2 work - present today only via
	// direct API use, not yet reachable through any UI creation flow.
	Binding *BindingInfo `json:"binding,omitempty"`
	// ShowInPlanning/PlanningVisibility/PredictionConfidence are all
	// server-computed - the frontend must not re-derive them. ShowInPlanning
	// is Core.ShowInPlanning()'s result: whether Calendar/Due Soon/any future
	// planning view should surface this item. PlanningVisibility is the raw
	// "auto"/"always"/"never" override value, shipped so the edit form can
	// display the current setting without re-deriving it. PredictionConfidence
	// is "measured" (a real computed average) or "estimated" (a fabricated
	// placeholder cadence, e.g. a binding or brand-new series with fewer than
	// 2 real data points) - lets the UI badge a predictedNext that isn't
	// reliable instead of presenting it as fact.
	ShowInPlanning       bool   `json:"showInPlanning"`
	PlanningVisibility   string `json:"planningVisibility"`
	PredictionConfidence string `json:"predictionConfidence"`
	// IconKey is set when the user has explicitly overridden this item's
	// icon with a built-in catalog icon (see lib/icon-map.ts's
	// resolveIconByKey) - nil means "use the auto-derived icon" (today's
	// unchanged default). Mutually exclusive with CustomIconID - see
	// tracked_items_icon_chk (00021_item_icons.sql).
	IconKey *string `json:"iconKey,omitempty"`
	// CustomIconID is set instead of IconKey when the user has selected one
	// of their own uploaded icons - the frontend builds the renderable
	// <img src> itself (GET /custom-icons/:id/image), same pattern as it
	// already owns URL-building via lib/items-api.ts's apiUrl.
	CustomIconID *string `json:"customIconId,omitempty"`
}

// BindingInfo describes a category/merchant/keyword binding - display
// fields only, mirroring what BankLink does for a series link.
type BindingInfo struct {
	Kind            string     `json:"kind"`
	Category        *string    `json:"category,omitempty"`
	MerchantID      *uuid.UUID `json:"merchantId,omitempty"`
	MerchantName    *string    `json:"merchantName,omitempty"`
	Keyword         *string    `json:"keyword,omitempty"`
	OccurrenceCount int        `json:"occurrenceCount"`
	AmountMean      float64    `json:"amountMean"`
	// MonthlySpend is the real sum of matching transactions in the
	// trailing 30 days - what a category/merchant/keyword binding
	// contributes to a "monthly recurring" total. Deliberately not
	// AmountMean * 30/avgIntervalDays (what monthlyEquivalent uses for
	// every other item type): a binding matches every transaction in a
	// category, not one bill per cycle, so avgIntervalDays measures the
	// gap between routine day-to-day purchases (often <2 days for
	// something like Groceries) - extrapolating a single purchase's price
	// across a 30-day cycle from that gap overstates real spend by an
	// order of magnitude, confirmed against real data (see lib/domain.ts's
	// monthlyEquivalent, which reads this field for a binding instead).
	MonthlySpend float64 `json:"monthlySpend"`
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

// RawRow is a tracked_items row left-joined against both possible 1:1
// subtype tables - used only by the list/enrich read path, which needs to
// handle both groups together in one batch. At most one side is ever
// populated: cadence* for subscription/obligation, stock* for
// consumable/durable, neither for a bank-linked row (EnrichItems derives
// those live from the series). Mutation paths use the narrower, type-safe
// CadenceRow/StockRow instead.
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

// hydrateIcon copies a RawRow/Row's icon-override columns onto an Item -
// shared by both EnrichItems' construction and any future read path so the
// mapping only lives in one place.
func hydrateIcon(out *Item, iconKey sql.NullString, customIconID uuid.NullUUID) {
	out.IconKey = NullStringPtr(iconKey)
	if customIconID.Valid {
		id := customIconID.UUID.String()
		out.CustomIconID = &id
	}
}

// TrackedColumns is the FROM/JOIN clause + column list shared by every
// query that loads a full tracked_items row - centralized so the two
// subtype joins are never accidentally added to one read path and
// forgotten in another.
const TrackedColumns = `
	SELECT ti.id, ti.name, ti.type, ti.category, ti.page, ti.price, ti.series_id,
	       ti.cadence_interval_days, ti.cadence_last_logged, ti.cadence_predicted_next,
	       ti.interval_min_days, ti.interval_max_days, ti.stock_last_logged, ti.stock_predicted_next,
	       ti.binding_kind, ti.binding_category, ti.binding_merchant_id, ti.binding_keyword,
	       ti.icon_key, ti.custom_icon_id, ti.planning_visibility
	FROM tracked_items_full ti`

func ScanRow(scan func(dest ...any) error) (RawRow, error) {
	var r RawRow
	err := scan(
		&r.ID, &r.Name, &r.Type, &r.Category, &r.Page, &r.Price, &r.SeriesID,
		&r.CadenceIntervalDays, &r.CadenceLastLogged, &r.CadencePredictedNext,
		&r.StockMinDays, &r.StockMaxDays, &r.StockLastLogged, &r.StockPredictedNext,
		&r.BindingKind, &r.BindingCategory, &r.BindingMerchantID, &r.BindingKeyword,
		&r.IconKey, &r.CustomIconID, &r.PlanningVisibility,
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
// computing avgIntervalDays/lastLogged/predictedNext/history from an
// item's linked payment_series where it has one, from a category/merchant/
// keyword binding where it has one of those instead (see server/aggregate),
// else from item_events. Series transactions load once for the whole
// batch, not per item - a binding's aggregate is resolved per item inside
// the loop below instead, since predicates are heterogeneous and batching
// them isn't worth it at this app's scale (see server/aggregate's own doc
// comment). today is the caller's own already-computed "now"; userID
// scopes each binding's aggregate query (the series path doesn't need it -
// a payment_series row is already scoped by construction).
// setHistoryDeletable mirrors StockDeleteEvent/CadenceDeleteEvent's real
// delete-safety rules (see stock.go) against each item's already-loaded
// history, so the frontend can hide the delete affordance on the one row
// that isn't safe to remove instead of surfacing a server error after the
// click. Cadence items (subscription/obligation) have no cycle-kind or
// purchase concept, so every row but a lone survivor is deletable there -
// the same rule CadenceDeleteEvent enforces (only ErrLastEvent).
func setHistoryDeletable(eventsByItem map[uuid.UUID][]HistoryEvent, itemTypeByID map[uuid.UUID]string, purchaseCountByItem, cycleCountByItem, adjustmentCountByItem map[uuid.UUID]int) {
	for itemID, events := range eventsByItem {
		if len(events) <= 1 {
			continue // zero value (false) already matches ErrLastEvent
		}
		itemType := itemTypeByID[itemID]
		cycleKind := EventKindForType(itemType)
		for i := range events {
			switch {
			case itemType == "consumable" && events[i].Kind == "purchase":
				remaining := purchaseCountByItem[itemID] - 1 - cycleCountByItem[itemID] - adjustmentCountByItem[itemID]
				events[i].Deletable = remaining >= 0
			case itemType == "durable" && events[i].Kind == cycleKind:
				events[i].Deletable = cycleCountByItem[itemID] > 1
			default:
				events[i].Deletable = true
			}
		}
	}
}

func EnrichItems(q Querier, userID uuid.UUID, today time.Time, rows []RawRow) ([]Item, error) {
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

	setHistoryDeletable(eventsByItem, itemTypeByID, purchaseCountByItem, cycleCountByItem, adjustmentCountByItem)

	result := make([]Item, 0, len(rows))
	for _, r := range rows {
		out := Item{
			ID:                   r.ID,
			Name:                 r.Name,
			Type:                 r.Type,
			Category:             r.Category,
			Page:                 NullStringPtr(r.Page),
			Price:                NullFloatPtr(r.Price),
			ShowInPlanning:       r.Core.ShowInPlanning(),
			PlanningVisibility:   r.Core.PlanningVisibility,
			PredictionConfidence: "measured",
		}
		hydrateIcon(&out, r.IconKey, r.CustomIconID)

		out.BankLinked = r.SeriesID.Valid
		if r.SeriesID.Valid {
			if link, ok := linkInfoBySeries[r.SeriesID.UUID]; ok {
				linkCopy := link
				out.BankLink = &linkCopy
				// A bank-linked item's real price is the series' own live
				// amount_mean, not tracked_items.price, which can go stale.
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
			// live series/transaction data - a bank-linked row's stored
			// columns are always NULL, nothing stale to fall back to.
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
				// Tier 3: brand-new series, no cadence signal anywhere yet -
				// out.AvgIntervalDays below is a fabricated placeholder, not
				// a real measurement.
				out.AvgIntervalDays = 30
				out.PredictionConfidence = "estimated"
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

		if r.BindingKind.Valid {
			predicate := aggregate.Predicate{Kind: r.BindingKind.String}
			binding := &BindingInfo{Kind: r.BindingKind.String}
			switch r.BindingKind.String {
			case "category":
				predicate.Category = r.BindingCategory.String
				binding.Category = NullStringPtr(r.BindingCategory)
			case "merchant":
				predicate.MerchantID = r.BindingMerchantID.UUID
				merchantID := r.BindingMerchantID.UUID
				binding.MerchantID = &merchantID
				var cleanName string
				if err := q.QueryRow(`SELECT clean_name FROM merchants WHERE id=$1`, merchantID).Scan(&cleanName); err == nil {
					binding.MerchantName = &cleanName
				}
			case "keyword":
				predicate.KeywordPattern = r.BindingKeyword.String
				binding.Keyword = NullStringPtr(r.BindingKeyword)
			}

			agg, err := aggregate.Aggregate(q, userID, predicate)
			if err != nil {
				return nil, err
			}
			binding.OccurrenceCount = agg.OccurrenceCount
			binding.AmountMean = agg.AmountMean
			out.Binding = binding
			if agg.AmountMean != 0 {
				amountMean := agg.AmountMean
				out.Price = &amountMean
			}

			var dates []time.Time
			history := make([]HistoryEvent, 0, maxItemBankHistory)
			// monthlySpendSince: real trailing-30-day spend, summed over
			// every matching transaction (agg.Transactions is unbounded,
			// unlike history/dates below which cap at maxItemBankHistory/
			// maxGapSamples) - see BindingInfo.MonthlySpend's doc comment
			// for why this, not a cadence extrapolation, is what a binding
			// contributes to a monthly total.
			monthlySpendSince := today.AddDate(0, 0, -30)
			var monthlySpend float64
			for _, t := range agg.Transactions {
				if !t.BookingDate.Valid {
					continue
				}
				d := t.BookingDate.Time.UTC()
				dates = append(dates, d)
				if !d.Before(monthlySpendSince) {
					monthlySpend += t.Amount
				}
				if len(history) < maxItemBankHistory {
					amount := t.Amount
					history = append(history, HistoryEvent{
						ID: t.ID, Date: d.Format("2006-01-02"), Kind: "payment", Price: &amount,
					})
				}
			}
			binding.MonthlySpend = monthlySpend
			// Two-tier derivation (no series-level tier 2 equivalent exists
			// for a binding - nothing precomputes/caches its avg_interval_days
			// the way payment_series does for a single series; see
			// server/aggregate's own doc comment). Below 2 matched
			// transactions falls straight to the same 30-day placeholder
			// tier 3 already uses.
			var lastLogged time.Time
			if len(dates) >= 2 {
				out.AvgIntervalDays = averageGapDays(dates)
				lastLogged = dates[0]
			} else {
				out.AvgIntervalDays = 30
				out.PredictionConfidence = "estimated"
				if len(dates) > 0 {
					lastLogged = dates[0]
				} else {
					lastLogged = today
				}
			}
			if out.AvgIntervalDays < 1 {
				out.AvgIntervalDays = 1
			}
			out.LastLogged = lastLogged.Format("2006-01-02")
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
	return EnrichItems(q, userID, today, trackedRows)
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
	items, err := EnrichItems(q, userID, today, []RawRow{r})
	if err != nil {
		return nil, err
	}
	if len(items) == 0 {
		return nil, ErrNotFound
	}
	return &items[0], nil
}
