package items

import (
	"database/sql"
	"fmt"
	"time"

	"github.com/devnyxie/relorum/spend"
	"github.com/devnyxie/relorum/tags"
	"github.com/google/uuid"
)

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
	// letting the user hit an error after clicking it. A bank charge can
	// always be taken off (see RemoveCharge).
	Deletable bool `json:"deletable"`
	// FromBank marks a bank charge: its date and amount are the bank's, not
	// editable here.
	FromBank bool `json:"fromBank"`
	// Price is in Currency (the charge's own); PrimaryPrice is it in the
	// user's primary currency at that day's rate, nil when no rate covers it.
	Currency     string   `json:"currency"`
	PrimaryPrice *float64 `json:"primaryPrice,omitempty"`
}

type Item struct {
	ID              uuid.UUID  `json:"id"`
	Name            string     `json:"name"`
	Type            string     `json:"type"`
	Tags            []tags.Tag `json:"tags"`
	AvgIntervalDays int        `json:"avgIntervalDays"`
	// Nil for a subscription/obligation with nothing paid yet.
	LastLogged *string `json:"lastLogged"`
	// Nil once a subscription is cancelled: nothing more is expected.
	PredictedNext *string `json:"predictedNext"`
	// Lifecycle is "active", or "ending"/"inactive" for a cancelled
	// subscription; Cancellations are its breaks, newest first (see
	// cancellation.go). ChargeAfterEndID is a bank charge dated after the
	// paid period ended.
	Lifecycle        string         `json:"lifecycle"`
	Cancellations    []Cancellation `json:"cancellations"`
	ChargeAfterEndID *uuid.UUID     `json:"chargeAfterEndId,omitempty"`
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
	// Rules are what the item follows at the bank (see charges.go).
	Rules []Rule `json:"rules"`
	// MonthlySpend is set for an item following a whole shop: an average
	// month of its real charges (see spend.Monthly), which is what it costs,
	// rather than one receipt stretched over the gap between visits.
	MonthlySpend *float64 `json:"monthlySpend,omitempty"`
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
	// LastViewedAt is when the owner last opened this item (RFC 3339), nil
	// if never - see MarkViewed.
	LastViewedAt *string `json:"lastViewedAt"`
	// PinnedAt is set while the item is pinned to the sidebar - see SetPinned.
	PinnedAt *string `json:"pinnedAt"`
	// Price and MonthlySpend are in Currency (its bank account's, or the
	// primary currency it was made in). PrimaryRate converts them to the
	// user's primary currency at today's rate; nil when no rate covers it.
	Currency    string   `json:"currency"`
	PrimaryRate *float64 `json:"primaryRate"`
}

// RawRow is a tracked_items row left-joined against both possible 1:1
// subtype tables - used only by the list/enrich read path, which needs to
// handle both groups together in one batch. Exactly one side is populated:
// cadence* for subscription/obligation, stock* for consumable/durable.
// Mutation paths use the narrower, type-safe CadenceRow/StockRow instead.
type RawRow struct {
	Core
	Type string

	CadenceIntervalDays sql.NullInt64
	CadenceLastLogged   sql.NullTime
	CadenceNextDue      sql.NullTime

	StockMinDays    sql.NullInt64
	StockMaxDays    sql.NullInt64
	StockLastLogged sql.NullTime
	StockNextDue    sql.NullTime

	LastViewedAt sql.NullTime
	PinnedAt     sql.NullTime
	Currency     string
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

func isoDatePtr(t sql.NullTime) *string {
	if !t.Valid {
		return nil
	}
	s := t.Time.UTC().Format("2006-01-02")
	return &s
}

func rfc3339Ptr(t sql.NullTime) *string {
	if !t.Valid {
		return nil
	}
	s := t.Time.UTC().Format(time.RFC3339)
	return &s
}

// TrackedColumns is the FROM/JOIN clause + column list shared by every
// query that loads a full tracked_items row - centralized so the two
// subtype joins are never accidentally added to one read path and
// forgotten in another.
const TrackedColumns = `
	SELECT ti.id, ti.name, ti.type, ti.page, ti.price,
	       ti.cadence_interval_days, ti.cadence_last_logged, ti.cadence_next_due,
	       ti.interval_min_days, ti.interval_max_days, ti.stock_last_logged, ti.stock_next_due,
	       ti.icon_key, ti.custom_icon_id, ti.planning_visibility, ti.last_viewed_at, ti.pinned_at,
	       ti.currency
	FROM tracked_items_full ti`

func ScanRow(scan func(dest ...any) error) (RawRow, error) {
	var r RawRow
	err := scan(
		&r.ID, &r.Name, &r.Type, &r.Page, &r.Price,
		&r.CadenceIntervalDays, &r.CadenceLastLogged, &r.CadenceNextDue,
		&r.StockMinDays, &r.StockMaxDays, &r.StockLastLogged, &r.StockNextDue,
		&r.IconKey, &r.CustomIconID, &r.PlanningVisibility, &r.LastViewedAt, &r.PinnedAt,
		&r.Currency,
	)
	return r, err
}

// setHistoryDeletable mirrors StockDeleteEvent/CadenceDeleteEvent's real
// delete-safety rules (see stock.go) against each item's already-loaded
// history, so the frontend can hide the delete affordance on the one row
// that isn't safe to remove instead of surfacing a server error after the
// click. Every cadence (subscription/obligation) row is deletable: with none
// left the item is due on its anchor date.
func setHistoryDeletable(eventsByItem map[uuid.UUID][]HistoryEvent, itemTypeByID map[uuid.UUID]string, purchaseCountByItem, cycleCountByItem, adjustmentCountByItem map[uuid.UUID]int) {
	for itemID, events := range eventsByItem {
		itemType := itemTypeByID[itemID]
		if !IsCadenceType(itemType) && len(events) <= 1 {
			continue // zero value (false) already matches ErrLastEvent
		}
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

// EnrichItems turns raw tracked_items rows into the API response shape:
// schedule from the item's own row, history from item_events (bank charges
// included), plus what it follows at the bank.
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

	tagsByItem, err := tags.ForItems(q, itemIDs)
	if err != nil {
		return nil, err
	}

	rulesByItem, err := loadRules(q, placeholders, idArgs)
	if err != nil {
		return nil, err
	}

	cancellationsByItem, err := loadCancellations(q, placeholders, idArgs)
	if err != nil {
		return nil, err
	}

	primaryRates, err := loadPrimaryRates(q, today, placeholders, idArgs)
	if err != nil {
		return nil, err
	}

	// created_at DESC is a tiebreaker, not the primary sort: several events
	// can legitimately share an occurred_at date, and without a secondary
	// key their relative order is undefined. Each price also comes in the
	// item's currency and the primary currency, at its own day's rate.
	eventRows, err := q.Query(
		fmt.Sprintf(`SELECT e.item_id, e.id, e.occurred_at, e.kind, e.price, e.currency, e.notes, e.transaction_id IS NOT NULL,
		        e.price * fx_rate(e.currency, ti.currency, e.occurred_at::date),
		        round(e.price * fx_rate(e.currency, u.primary_currency, e.occurred_at::date), 2)
		 FROM item_events e
		 JOIN tracked_items ti ON ti.id = e.item_id
		 JOIN users u ON u.id = ti.user_id
		 WHERE e.item_id IN (%s) ORDER BY e.occurred_at DESC, e.created_at DESC`, placeholders),
		idArgs...,
	)
	if err != nil {
		return nil, err
	}
	eventsByItem := map[uuid.UUID][]HistoryEvent{}
	purchaseCountByItem := map[uuid.UUID]int{}
	cycleCountByItem := map[uuid.UUID]int{}
	adjustmentCountByItem := map[uuid.UUID]int{}
	recentChargesByItem := map[uuid.UUID]float64{}
	chargeCountByItem := map[uuid.UUID]int{}
	spendSince := spend.WindowStart(today)
	for eventRows.Next() {
		var itemID, eventID uuid.UUID
		var occurredAt time.Time
		var kind string
		var price, itemPrice, primaryPrice sql.NullFloat64
		var currency string
		var notes sql.NullString
		var fromBank bool
		if err := eventRows.Scan(&itemID, &eventID, &occurredAt, &kind, &price, &currency, &notes, &fromBank, &itemPrice, &primaryPrice); err != nil {
			continue
		}
		occurredAt = occurredAt.UTC()
		he := HistoryEvent{ID: eventID, Date: occurredAt.Format("2006-01-02"), Kind: kind, FromBank: fromBank,
			Currency: currency, PrimaryPrice: NullFloatPtr(primaryPrice)}
		if fromBank {
			chargeCountByItem[itemID]++
			if itemPrice.Valid && !occurredAt.Before(spendSince) {
				recentChargesByItem[itemID] += itemPrice.Float64
			}
		}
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
	for _, events := range eventsByItem {
		for i := range events {
			if events[i].FromBank {
				events[i].Deletable = true
			}
		}
	}

	result := make([]Item, 0, len(rows))
	for _, r := range rows {
		rules := rulesByItem[r.ID]
		followsShop := false
		for _, rule := range rules {
			followsShop = followsShop || rule.Kind == "shop"
		}
		out := Item{
			ID:                   r.ID,
			Name:                 r.Name,
			Type:                 r.Type,
			Page:                 NullStringPtr(r.Page),
			Price:                NullFloatPtr(r.Price),
			ShowInPlanning:       r.Core.ShowInPlanning(followsShop),
			PlanningVisibility:   r.Core.PlanningVisibility,
			PredictionConfidence: "measured",
			Tags:                 tagsByItem[r.ID],
			Rules:                rules,
			Currency:             r.Currency,
			PrimaryRate:          primaryRates[r.ID],
		}
		if out.Tags == nil {
			out.Tags = []tags.Tag{}
		}
		if out.Rules == nil {
			out.Rules = []Rule{}
		}
		hydrateIcon(&out, r.IconKey, r.CustomIconID)
		out.LastViewedAt = rfc3339Ptr(r.LastViewedAt)
		out.PinnedAt = rfc3339Ptr(r.PinnedAt)
		// One charge says when, not how often: the rhythm is still a guess.
		if len(rules) > 0 && chargeCountByItem[r.ID] < 2 {
			out.PredictionConfidence = "estimated"
		}
		if followsShop {
			monthly := spend.Monthly(recentChargesByItem[r.ID])
			out.MonthlySpend = &monthly
		}

		var nextDue time.Time
		if IsStockType(r.Type) {
			minDays := int(r.StockMinDays.Int64)
			maxDays := int(r.StockMaxDays.Int64)
			out.AvgIntervalDays = stockMidpoint(minDays, maxDays)
			out.IntervalMinDays = &minDays
			out.IntervalMaxDays = &maxDays
			out.LastLogged = isoDatePtr(r.StockLastLogged)
			nextDue = r.StockNextDue.Time
		} else {
			out.AvgIntervalDays = int(r.CadenceIntervalDays.Int64)
			out.LastLogged = isoDatePtr(r.CadenceLastLogged)
			nextDue = r.CadenceNextDue.Time
		}
		out.Cancellations = cancellationsByItem[r.ID]
		if out.Cancellations == nil {
			out.Cancellations = []Cancellation{}
		}
		var open *Cancellation
		out.Lifecycle, open = lifecycle(out.Cancellations, today)
		if out.Lifecycle == LifecycleActive {
			next := nextDue.UTC().Format("2006-01-02")
			out.PredictedNext = &next
		}
		out.StockCount = purchaseCountByItem[r.ID] - cycleCountByItem[r.ID] - adjustmentCountByItem[r.ID]
		if out.StockCount < 0 {
			out.StockCount = 0
		}
		out.History = eventsByItem[r.ID]
		if out.History == nil {
			out.History = []HistoryEvent{}
		}
		out.ChargeAfterEndID = chargeAfterEnd(out.History, open)
		result = append(result, out)
	}

	return result, nil
}

// loadRules names what each item follows: a bill by its series' name, a
// shop by its merchant's.
func loadRules(q Querier, placeholders string, idArgs []any) (map[uuid.UUID][]Rule, error) {
	rows, err := q.Query(
		fmt.Sprintf(`SELECT r.item_id, r.id, r.kind, COALESCE(ps.resolved_name, m.clean_name, ''),
		        ba.id IS NOT NULL, COALESCE(NULLIF(ba.name, ''), ba.iban, ''), COALESCE(bc.custom_name, bc.aspsp_name, '')
		 FROM item_rules r
		 LEFT JOIN payment_series_resolved ps ON ps.id = r.series_id
		 LEFT JOIN merchants m ON m.id = r.merchant_id
		 LEFT JOIN accounts ba ON ba.id = COALESCE(r.account_id, ps.account_id)
		 LEFT JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE r.item_id IN (%s) ORDER BY r.created_at`, placeholders),
		idArgs...,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[uuid.UUID][]Rule{}
	for rows.Next() {
		var itemID uuid.UUID
		var rule Rule
		var kind string
		var hasAccount bool
		var account RuleAccount
		if err := rows.Scan(&itemID, &rule.ID, &kind, &rule.Name, &hasAccount, &account.Name, &account.Bank); err != nil {
			return nil, err
		}
		if hasAccount {
			rule.Account = &account
		}
		rule.Kind = apiRuleKind(kind)
		out[itemID] = append(out[itemID], rule)
	}
	return out, rows.Err()
}

// loadPrimaryRates is today's rate from each item's currency to its owner's
// primary currency; an item no rate covers is left out.
func loadPrimaryRates(q Querier, today time.Time, placeholders string, idArgs []any) (map[uuid.UUID]*float64, error) {
	rows, err := q.Query(
		fmt.Sprintf(`SELECT ti.id, fx_rate(ti.currency, u.primary_currency, $%d::date)
		 FROM tracked_items ti JOIN users u ON u.id = ti.user_id
		 WHERE ti.id IN (%s)`, len(idArgs)+1, placeholders),
		append(append([]any{}, idArgs...), today)...,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[uuid.UUID]*float64{}
	for rows.Next() {
		var id uuid.UUID
		var rate sql.NullFloat64
		if err := rows.Scan(&id, &rate); err != nil {
			return nil, err
		}
		out[id] = NullFloatPtr(rate)
	}
	return out, rows.Err()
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
