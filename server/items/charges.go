package items

import (
	"database/sql"
	"errors"
	"math"
	"time"

	"github.com/google/uuid"
)

// An item owns bank charges: each one is an item_events row pointing at its
// transaction, so a bank-fed item keeps its own schedule like any other and
// its charges move it along. Charges arrive by a rule (see rules.go) or by
// hand. A transaction belongs to at most one
// item (item_events_transaction_id_idx), so no monthly total counts it twice.
// See 00034_items_own_charges.sql.

var ErrRuleTaken = errors.New("another item already follows this")
var ErrRuleNotFound = errors.New("rule not found")
var ErrChargeNotFound = errors.New("charge not found")
var ErrChargeFromBank = errors.New("a bank charge's date and amount come from the bank")

// BankSource is what a new item starts from at the bank: a bill, a whole
// shop, or specific charges.
type BankSource struct {
	SeriesID uuid.NullUUID
	// Whole follows everything from the bill's payee, not just the bill;
	// AmountMin/Max only its payments between those amounts, exactly.
	Whole                bool
	AmountMin, AmountMax *float64
	MerchantID           uuid.NullUUID
	// AccountID scopes a shop to one account (one person's); unset is
	// every account.
	AccountID      uuid.NullUUID
	TransactionIDs []uuid.UUID
}

func (s BankSource) Empty() bool {
	return !s.SeriesID.Valid && !s.MerchantID.Valid && len(s.TransactionIDs) == 0
}

// Schedule is the rhythm a new item starts with: an interval for what
// renews, a range of days for what runs out.
type Schedule struct {
	IntervalDays int
	// IntervalSet when the user chose it, over what the bank measures.
	IntervalSet      bool
	MinDays, MaxDays int
}

// CreateFromBank creates an item whose history starts with bank charges:
// its schedule row is a placeholder until the charges arrive and set the
// real dates, so no hand-logged entry is invented next to them.
func CreateFromBank(q Querier, userID uuid.UUID, itemType, name string, page sql.NullString, schedule Schedule, planningVisibility string, source BankSource, today time.Time) (uuid.UUID, error) {
	itemID, err := uuid.NewRandom()
	if err != nil {
		return uuid.Nil, err
	}
	currency, err := sourceCurrency(q, userID, source)
	if err != nil {
		return uuid.Nil, err
	}
	if _, err := q.Exec(
		`INSERT INTO tracked_items (id, user_id, name, type, page, created_at, planning_visibility, currency) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
		itemID, userID, name, itemType, page, time.Now().UTC(), planningVisibility, currency,
	); err != nil {
		return uuid.Nil, err
	}
	if IsStockType(itemType) {
		_, err = q.Exec(
			`INSERT INTO item_stock_profiles (item_id, interval_min_days, interval_max_days, last_logged) VALUES ($1,$2,$3,$4)`,
			itemID, schedule.MinDays, schedule.MaxDays, today,
		)
	} else {
		_, err = q.Exec(
			`INSERT INTO item_cadence_schedules (item_id, interval_days, interval_set, anchor_date) VALUES ($1,$2,$3,$4)`,
			itemID, schedule.IntervalDays, schedule.IntervalSet, today.AddDate(0, 0, schedule.IntervalDays),
		)
	}
	if err != nil {
		return uuid.Nil, err
	}
	if source.SeriesID.Valid || source.MerchantID.Valid {
		if err := AddRule(q, userID, itemID, source, today); err != nil {
			return uuid.Nil, err
		}
	}
	if len(source.TransactionIDs) > 0 {
		if err := AssignCharges(q, userID, itemID, source.TransactionIDs); err != nil {
			return uuid.Nil, err
		}
		// A new subscription may have been charged only once so far.
		if err := followPicked(q, userID, itemID, 1); err != nil {
			return uuid.Nil, err
		}
	}
	return itemID, nil
}

// sourceCurrency is the currency the bank source charges in - an item
// started from it is priced in that. NULL (the user's) when unknown.
func sourceCurrency(q Querier, userID uuid.UUID, source BankSource) (sql.NullString, error) {
	var currency sql.NullString
	var err error
	switch {
	case source.SeriesID.Valid:
		err = q.QueryRow(`SELECT currency FROM payment_series WHERE id=$1 AND user_id=$2`, source.SeriesID.UUID, userID).Scan(&currency)
	case source.MerchantID.Valid:
		err = q.QueryRow(
			`SELECT ps.currency FROM payment_series ps
			 WHERE ps.user_id=$1 AND ps.merchant_id=$2 AND ($3::uuid IS NULL OR ps.account_id=$3)
			 ORDER BY ps.last_seen DESC LIMIT 1`,
			userID, source.MerchantID.UUID, source.AccountID,
		).Scan(&currency)
	case len(source.TransactionIDs) > 0:
		err = q.QueryRow(`SELECT t.currency FROM transactions t WHERE t.id=$1`, source.TransactionIDs[0]).Scan(&currency)
	}
	if err == sql.ErrNoRows {
		return sql.NullString{}, nil
	}
	return currency, err
}

// chargeKindSQL is the history kind a charge becomes for the item's type:
// paying for a consumable is buying more of it, for everything else it's
// the type's own cycle event.
const chargeKindSQL = `CASE ti.type WHEN 'consumable' THEN 'purchase' WHEN 'durable' THEN 'replacement' WHEN 'subscription' THEN 'renewal' ELSE 'payment' END`

// The user's debits, from any of their banks in any currency: the only
// charges an item can own.
const ownChargesSQL = `
	FROM transactions t
	JOIN accounts ba ON ba.id = t.account_id
	WHERE ba.user_id = $1 AND t.credit_debit = 'DBIT' AND t.booking_date IS NOT NULL`

// ApplyRules gives every rule the charges it takes (rules.go) that no item
// owns yet and the rule's item hasn't turned down. The most specific claims
// first: a rule at one amount, then a payee followed on one account (one
// person's), then on every account - so a household rule never takes a
// charge someone's own item follows. Run after every sync and whenever a
// rule changes.
func ApplyRules(q Querier, userID uuid.UUID) error {
	touched := map[uuid.UUID]bool{}
	for _, scope := range []string{
		`r.amount_min IS NOT NULL`,
		`r.amount_min IS NULL AND r.account_id IS NOT NULL`,
		`r.amount_min IS NULL AND r.account_id IS NULL`,
	} {
		claimFrom := `
			FROM item_rules r
			JOIN tracked_items ti ON ti.id = r.item_id
			JOIN payment_series ps ON ps.user_id = r.user_id AND ` + rulePayeeSQL + `
			JOIN transactions t ON t.series_id = ps.id
			JOIN accounts ba ON ba.id = t.account_id
			` + ruleMedianSQL
		claimWhere := `
			WHERE r.user_id = $1 AND ba.user_id = $1 AND ` + scope + ` AND ` + ruleAccountSQL + `
			  AND t.credit_debit = 'DBIT' AND t.booking_date IS NOT NULL
			  AND ` + unclaimedSQL + ` AND ` + ruleTakesSQL
		// A charge the item already has an entry for (logged by hand, or a
		// charge whose transaction a bank disconnect deleted) is that entry:
		// link it rather than add the same payment twice. One entry per
		// charge and one charge per entry.
		if err := collectItems(q, touched,
			`UPDATE item_events e SET transaction_id = m.tx_id, occurred_at = m.booked, price = m.amount, currency = m.currency
			 FROM (
			   SELECT DISTINCT ON (c.tx_id) c.* FROM (
			     SELECT DISTINCT ON (e2.id) e2.id AS event_id, t.id AS tx_id, t.booking_date AS booked,
			            abs(t.amount) AS amount, t.currency, abs(e2.occurred_at - t.booking_date) AS gap `+claimFrom+`
			     JOIN item_events e2 ON e2.item_id = r.item_id AND `+handEntrySQL+claimWhere+`
			     ORDER BY e2.id, gap, t.id
			   ) c ORDER BY c.tx_id, c.gap, c.event_id
			 ) m
			 WHERE e.id = m.event_id
			 RETURNING e.item_id`, userID); err != nil {
			return err
		}
		if err := collectItems(q, touched,
			`INSERT INTO item_events (id, item_id, occurred_at, kind, price, currency, transaction_id)
			 SELECT DISTINCT ON (t.id) gen_random_uuid(), r.item_id, t.booking_date, `+chargeKindSQL+`, abs(t.amount), t.currency, t.id `+claimFrom+claimWhere+`
			 ORDER BY t.id, r.created_at
			 ON CONFLICT DO NOTHING
			 RETURNING item_id`, userID); err != nil {
			return err
		}
	}
	for id := range touched {
		if err := refreshFromCharges(q, id); err != nil {
			return err
		}
	}
	return syncTrackedSeries(q, userID)
}

// ApplyRulesForAll runs ApplyRules for everyone who follows something: on
// boot, so a change to how rules match reaches charges already synced.
func ApplyRulesForAll(db *sql.DB) error {
	userIDs, err := scanIDs(db.Query(`SELECT DISTINCT user_id FROM item_rules`))
	if err != nil {
		return err
	}
	for _, userID := range userIDs {
		tx, err := db.Begin()
		if err != nil {
			return err
		}
		if err := ApplyRules(tx, userID); err != nil {
			tx.Rollback()
			return err
		}
		if err := tx.Commit(); err != nil {
			return err
		}
	}
	return nil
}

// handEntrySQL matches a hand-logged entry e2 to the bank charge t it
// records: within a few days, at about its amount or with none given.
const handEntrySQL = `e2.transaction_id IS NULL
	AND e2.occurred_at BETWEEN t.booking_date - 5 AND t.booking_date + 5
	AND (e2.price IS NULL OR (e2.currency = t.currency AND abs(e2.price - abs(t.amount)) <= abs(t.amount) * 0.05))`

// collectItems runs a statement returning item ids and adds them to touched.
func collectItems(q Querier, touched map[uuid.UUID]bool, query string, args ...any) error {
	rows, err := q.Query(query, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return err
		}
		touched[id] = true
	}
	return rows.Err()
}

// AssignCharges puts specific charges on an item by hand. A charge another
// item owns moves here: picking it by hand beats any rule.
func AssignCharges(q Querier, userID, itemID uuid.UUID, transactionIDs []uuid.UUID) error {
	if _, err := LoadOwned(q, userID, itemID); err != nil {
		return err
	}
	affected := map[uuid.UUID]bool{itemID: true}
	for _, txID := range transactionIDs {
		var owned bool
		if err := q.QueryRow(`SELECT EXISTS(SELECT 1 `+ownChargesSQL+` AND t.id = $2)`, userID, txID).Scan(&owned); err != nil {
			return err
		}
		if !owned {
			return ErrChargeNotFound
		}
		var previous uuid.NullUUID
		if err := q.QueryRow(`DELETE FROM item_events WHERE transaction_id=$1 RETURNING item_id`, txID).Scan(&previous); err != nil && err != sql.ErrNoRows {
			return err
		}
		if previous.Valid {
			affected[previous.UUID] = true
		}
		if _, err := q.Exec(`DELETE FROM item_charge_exclusions WHERE item_id=$1 AND transaction_id=$2`, itemID, txID); err != nil {
			return err
		}
		// The same payment already in the history (logged by hand) becomes
		// this charge rather than a second entry.
		res, err := q.Exec(
			`UPDATE item_events e SET transaction_id=t.id, occurred_at=t.booking_date, price=abs(t.amount), currency=t.currency
			 FROM transactions t WHERE t.id=$2 AND e.id = (
			   SELECT e2.id FROM item_events e2 WHERE e2.item_id=$1 AND `+handEntrySQL+`
			   ORDER BY abs(e2.occurred_at - t.booking_date) LIMIT 1)`,
			itemID, txID,
		)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n > 0 {
			continue
		}
		if _, err := q.Exec(
			`INSERT INTO item_events (id, item_id, occurred_at, kind, price, currency, transaction_id)
			 SELECT gen_random_uuid(), ti.id, t.booking_date, `+chargeKindSQL+`, abs(t.amount), t.currency, t.id
			 FROM tracked_items ti, transactions t WHERE ti.id=$1 AND t.id=$2`,
			itemID, txID,
		); err != nil {
			return err
		}
	}
	for id := range affected {
		if err := refreshFromCharges(q, id); err != nil {
			return err
		}
	}
	if err := followPicked(q, userID, itemID, 2); err != nil {
		return err
	}
	return syncTrackedSeries(q, userID)
}

// RemoveCharge takes a charge off an item. If one of the item's rules
// matches it, an exclusion keeps the rule from putting it back.
func RemoveCharge(q Querier, userID, itemID, eventID uuid.UUID) error {
	if _, err := LoadOwned(q, userID, itemID); err != nil {
		return err
	}
	var txID uuid.NullUUID
	err := q.QueryRow(`DELETE FROM item_events WHERE id=$1 AND item_id=$2 RETURNING transaction_id`, eventID, itemID).Scan(&txID)
	if err == sql.ErrNoRows {
		return ErrEventNotFound
	}
	if err != nil {
		return err
	}
	if txID.Valid {
		if _, err := q.Exec(
			`INSERT INTO item_charge_exclusions (item_id, transaction_id)
			 SELECT $1, $2 WHERE EXISTS (SELECT 1 FROM item_rules WHERE item_id=$1)
			 ON CONFLICT DO NOTHING`,
			itemID, txID.UUID,
		); err != nil {
			return err
		}
	}
	if err := refreshFromCharges(q, itemID); err != nil {
		return err
	}
	return syncTrackedSeries(q, userID)
}

// IsCharge reports whether a history entry is a bank charge (as opposed to
// something logged by hand).
func IsCharge(q Querier, itemID, eventID uuid.UUID) (bool, error) {
	var isCharge bool
	err := q.QueryRow(`SELECT transaction_id IS NOT NULL FROM item_events WHERE id=$1 AND item_id=$2`, eventID, itemID).Scan(&isCharge)
	if err == sql.ErrNoRows {
		return false, ErrEventNotFound
	}
	return isCharge, err
}

// refreshFromCharges moves an item's schedule and price along after its
// charges changed: the price becomes what the latest charge cost, a bill's
// rhythm follows the bank's measured one unless the user chose it, and dates
// follow the history.
func refreshFromCharges(q Querier, itemID uuid.UUID) error {
	var itemType string
	var latestPrice sql.NullFloat64
	// The latest charge in the item's own currency: one from another
	// currency (a shop followed on two banks) at its day's rate.
	if err := q.QueryRow(
		`SELECT ti.type, (SELECT round(e.price * fx_rate(e.currency, ti.currency, e.occurred_at), 2)
		                  FROM item_events e WHERE e.item_id = ti.id AND e.transaction_id IS NOT NULL
		                  ORDER BY e.occurred_at DESC, e.created_at DESC LIMIT 1)
		 FROM tracked_items ti WHERE ti.id=$1`,
		itemID,
	).Scan(&itemType, &latestPrice); err != nil {
		return err
	}
	if latestPrice.Valid {
		if _, err := q.Exec(`UPDATE tracked_items SET price=$1 WHERE id=$2`, latestPrice.Float64, itemID); err != nil {
			return err
		}
	}

	if IsStockType(itemType) {
		var minDays, maxDays int
		if err := q.QueryRow(`SELECT interval_min_days, interval_max_days FROM item_stock_profiles WHERE item_id=$1`, itemID).Scan(&minDays, &maxDays); err != nil {
			return err
		}
		return RecomputeStockStats(q, itemID, minDays, maxDays, EventKindForType(itemType))
	}

	// A followed bill's rhythm is its charges' own: the median gap
	// between them, ignoring a second charge days after the first.
	var interval sql.NullFloat64
	if err := q.QueryRow(
		`SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY g.gap) FROM (
		   SELECT e.occurred_at - lag(e.occurred_at) OVER (ORDER BY e.occurred_at) AS gap
		   FROM item_events e WHERE e.item_id = $1 AND e.transaction_id IS NOT NULL
		 ) g
		 WHERE g.gap >= 5 AND EXISTS (SELECT 1 FROM item_rules r WHERE r.item_id = $1)
		 HAVING count(*) >= 2`,
		itemID,
	).Scan(&interval); err != nil && err != sql.ErrNoRows {
		return err
	}
	if !interval.Valid {
		return nil
	}
	_, err := q.Exec(`UPDATE item_cadence_schedules SET interval_days=$1 WHERE item_id=$2 AND NOT interval_set`, int(math.Round(interval.Float64)), itemID)
	return err
}

// ErrCurrencyFromBank: a followed item is priced in its charges' currency.
var ErrCurrencyFromBank = errors.New("a followed item's currency comes from the bank")

// SetCurrency re-prices a manual item in another currency; the caller has
// converted its price already. Logged entries keep their own currency.
func SetCurrency(q Querier, userID, itemID uuid.UUID, currency string) error {
	res, err := q.Exec(
		`UPDATE tracked_items SET currency=$3 WHERE id=$1 AND user_id=$2
		 AND NOT EXISTS (SELECT 1 FROM item_rules WHERE item_id=$1)`,
		itemID, userID, currency,
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrCurrencyFromBank
	}
	return nil
}

// editablePrice resolves the price an item edit stores. An item that follows
// bank charges takes its price from them, so an edit keeps the stored one
// instead of requiring or overwriting it.
func editablePrice(q Querier, itemID uuid.UUID, stored sql.NullFloat64, edited *float64, required bool) (*float64, error) {
	var bankFed bool
	if err := q.QueryRow(`SELECT EXISTS(SELECT 1 FROM item_rules WHERE item_id=$1)`, itemID).Scan(&bankFed); err != nil {
		return nil, err
	}
	if bankFed {
		if !stored.Valid {
			return nil, nil
		}
		return &stored.Float64, nil
	}
	if edited == nil && required {
		return nil, ErrPriceRequired
	}
	return edited, nil
}
