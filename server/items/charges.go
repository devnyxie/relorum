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
// its charges move it along. Charges arrive by a rule (a bill, or every
// charge from one shop) or by hand. A transaction belongs to at most one
// item (item_events_transaction_id_idx), so no monthly total counts it twice.
// See 00034_items_own_charges.sql.

// Rule kinds as stored, and as the API names them.
const (
	ruleBill = "series"
	ruleShop = "merchant"
)

var ErrRuleTaken = errors.New("another item already follows this")
var ErrRuleNotFound = errors.New("rule not found")
var ErrChargeNotFound = errors.New("charge not found")
var ErrChargeFromBank = errors.New("a bank charge's date and amount come from the bank")

// BankSource is what a new item starts from at the bank: a bill, a whole
// shop, or specific charges.
type BankSource struct {
	SeriesID   uuid.NullUUID
	MerchantID uuid.NullUUID
	// AccountID scopes a shop to one account (one person's); unset is
	// every account.
	AccountID      uuid.NullUUID
	TransactionIDs []uuid.UUID
}

func (s BankSource) Empty() bool {
	return !s.SeriesID.Valid && !s.MerchantID.Valid && len(s.TransactionIDs) == 0
}

// CreateFromBank creates an item whose history starts with bank charges:
// its schedule row is a placeholder until the charges arrive and set the
// real dates, so no hand-logged entry is invented next to them.
func CreateFromBank(q Querier, userID uuid.UUID, itemType, name string, page sql.NullString, intervalDays, minDays, maxDays int, planningVisibility string, source BankSource, today time.Time) (uuid.UUID, error) {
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
			`INSERT INTO item_stock_profiles (item_id, interval_min_days, interval_max_days, last_logged, predicted_next) VALUES ($1,$2,$3,$4,$5)`,
			itemID, minDays, maxDays, today, today.AddDate(0, 0, maxDays),
		)
	} else {
		_, err = q.Exec(
			`INSERT INTO item_cadence_schedules (item_id, interval_days, last_logged, predicted_next) VALUES ($1,$2,$3,$4)`,
			itemID, intervalDays, today, today.AddDate(0, 0, intervalDays),
		)
	}
	if err != nil {
		return uuid.Nil, err
	}
	if source.SeriesID.Valid || source.MerchantID.Valid {
		if err := AddRule(q, userID, itemID, source.SeriesID, source.MerchantID, source.AccountID, today); err != nil {
			return uuid.Nil, err
		}
	}
	if len(source.TransactionIDs) > 0 {
		if err := AssignCharges(q, userID, itemID, source.TransactionIDs, today); err != nil {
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
		err = q.QueryRow(`SELECT t.currency FROM bank_transactions t WHERE t.id=$1`, source.TransactionIDs[0]).Scan(&currency)
	}
	if err == sql.ErrNoRows {
		return sql.NullString{}, nil
	}
	return currency, err
}

// Rule is what an item follows at the bank, as shown on the item.
type Rule struct {
	ID   uuid.UUID `json:"id"`
	Kind string    `json:"kind"` // "bill" | "shop"
	Name string    `json:"name"`
	// Account is whose charges it follows; nil for a shop on every account.
	Account *RuleAccount `json:"account"`
}

type RuleAccount struct {
	Name string `json:"name"`
	// The bank's name: the user's own for it, else the bank's.
	Bank string `json:"bank"`
}

func apiRuleKind(kind string) string {
	if kind == ruleShop {
		return "shop"
	}
	return "bill"
}

// chargeKindSQL is the history kind a charge becomes for the item's type:
// paying for a consumable is buying more of it, for everything else it's
// the type's own cycle event.
const chargeKindSQL = `CASE ti.type WHEN 'consumable' THEN 'purchase' WHEN 'durable' THEN 'replacement' WHEN 'subscription' THEN 'renewal' ELSE 'payment' END`

// The user's debits, from any of their banks in any currency: the only
// charges an item can own.
const ownChargesSQL = `
	FROM bank_transactions t
	JOIN accounts ba ON ba.id = t.account_id
	WHERE ba.user_id = $1 AND t.credit_debit = 'DBIT' AND t.booking_date IS NOT NULL`

// ApplyRules gives every rule the user's charges it matches that no item
// owns yet and the rule's item hasn't excluded. The most specific claims
// first: bills, then a shop followed on one account (one person's), then a
// shop followed on every account - so a household rule never takes a
// charge someone's own item follows. Run after every sync and whenever a
// rule is added.
func ApplyRules(q Querier, userID uuid.UUID, today time.Time) error {
	touched := map[uuid.UUID]bool{}
	passes := []struct{ kind, scope string }{
		{ruleBill, `TRUE`},
		{ruleShop, `r.account_id IS NOT NULL`},
		{ruleShop, `r.account_id IS NULL`},
	}
	for _, pass := range passes {
		kind := pass.kind
		match := `ps.id = r.series_id`
		if kind == ruleShop {
			match = `ps.merchant_id = r.merchant_id AND ps.user_id = r.user_id AND (r.account_id IS NULL OR ps.account_id = r.account_id)`
		}
		// The rule's unclaimed charges, $1 the user, $2 the rule kind.
		claimFrom := `
			FROM item_rules r
			JOIN tracked_items ti ON ti.id = r.item_id
			JOIN payment_series ps ON ` + match + `
			JOIN bank_transactions t ON t.series_id = ps.id
			JOIN accounts ba ON ba.id = t.account_id`
		claimWhere := `
			WHERE r.user_id = $1 AND r.kind = $2 AND ba.user_id = $1 AND ` + pass.scope + `
			  AND t.credit_debit = 'DBIT' AND t.booking_date IS NOT NULL
			  AND NOT EXISTS (SELECT 1 FROM item_events e WHERE e.transaction_id = t.id)
			  AND NOT EXISTS (SELECT 1 FROM item_charge_exclusions x WHERE x.item_id = r.item_id AND x.transaction_id = t.id)`
		// A charge the item already has an entry for (logged by hand, or a
		// charge whose transaction a bank disconnect deleted) is that entry:
		// link it rather than add the same payment twice. One entry per
		// charge and one charge per entry.
		if err := collectItems(q, touched,
			`UPDATE item_events e SET transaction_id = m.tx_id
			 FROM (
			   SELECT DISTINCT ON (c.tx_id) c.tx_id, c.event_id FROM (
			     SELECT DISTINCT ON (e2.id) e2.id AS event_id, t.id AS tx_id `+claimFrom+`
			     JOIN item_events e2 ON e2.item_id = r.item_id AND e2.transaction_id IS NULL
			       AND e2.occurred_at = t.booking_date AND e2.price = abs(t.amount) AND e2.currency = t.currency `+claimWhere+`
			     ORDER BY e2.id, t.id
			   ) c ORDER BY c.tx_id, c.event_id
			 ) m
			 WHERE e.id = m.event_id
			 RETURNING e.item_id`, userID, kind); err != nil {
			return err
		}
		if err := collectItems(q, touched,
			`INSERT INTO item_events (id, item_id, occurred_at, kind, price, currency, transaction_id)
			 SELECT gen_random_uuid(), r.item_id, t.booking_date, `+chargeKindSQL+`, abs(t.amount), t.currency, t.id `+claimFrom+claimWhere+`
			 ON CONFLICT DO NOTHING
			 RETURNING item_id`, userID, kind); err != nil {
			return err
		}
	}
	for id := range touched {
		if err := refreshFromCharges(q, id, today); err != nil {
			return err
		}
	}
	return nil
}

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

// AddRule makes the item follow a bill (seriesID) or every charge from a
// shop (merchantID) - on one account (accountID) or all - then claims what
// it matches.
func AddRule(q Querier, userID, itemID uuid.UUID, seriesID, merchantID, accountID uuid.NullUUID, today time.Time) error {
	if _, err := LoadOwned(q, userID, itemID); err != nil {
		return err
	}
	var owned bool
	var err error
	switch {
	case seriesID.Valid:
		err = q.QueryRow(`SELECT EXISTS(SELECT 1 FROM payment_series WHERE id=$1 AND user_id=$2)`, seriesID.UUID, userID).Scan(&owned)
	case merchantID.Valid:
		err = q.QueryRow(
			`SELECT EXISTS(SELECT 1 FROM payment_series WHERE merchant_id=$1 AND user_id=$2 AND ($3::uuid IS NULL OR account_id=$3))`,
			merchantID.UUID, userID, accountID,
		).Scan(&owned)
	default:
		return ErrRuleNotFound
	}
	if err != nil {
		return err
	}
	if !owned {
		return ErrRuleNotFound
	}

	kind := ruleBill
	if merchantID.Valid {
		kind = ruleShop
	} else {
		accountID = uuid.NullUUID{} // a bill's account is its series'
	}
	var taken bool
	if err := q.QueryRow(
		`SELECT EXISTS(SELECT 1 FROM item_rules WHERE user_id=$1
		   AND (series_id=$2 OR (merchant_id=$3 AND account_id IS NOT DISTINCT FROM $4)))`,
		userID, seriesID, merchantID, accountID,
	).Scan(&taken); err != nil {
		return err
	}
	if taken {
		return ErrRuleTaken
	}
	if _, err := q.Exec(
		`INSERT INTO item_rules (item_id, user_id, kind, series_id, merchant_id, account_id) VALUES ($1,$2,$3,$4,$5,$6)`,
		itemID, userID, kind, seriesID, merchantID, accountID,
	); err != nil {
		return err
	}
	// An item with no bank charges yet takes the currency its new source
	// charges in: binding a manual item to a bank prices it like the bank.
	// Its set price converts along; logged entries keep their own currency.
	currency, err := sourceCurrency(q, userID, BankSource{SeriesID: seriesID, MerchantID: merchantID, AccountID: accountID})
	if err != nil {
		return err
	}
	if currency.Valid {
		if _, err := q.Exec(
			`UPDATE tracked_items ti SET currency=$2, price=round(ti.price * fx_rate(ti.currency, $2, $3), 2)
			 WHERE ti.id=$1 AND ti.currency <> $2
			 AND (ti.price IS NULL OR fx_rate(ti.currency, $2, $3) IS NOT NULL)
			 AND NOT EXISTS (SELECT 1 FROM item_events e WHERE e.item_id = ti.id AND e.transaction_id IS NOT NULL)`,
			itemID, currency.String, today,
		); err != nil {
			return err
		}
	}
	if seriesID.Valid {
		// A followed bill is no longer a suggestion and goes by the item's
		// name; reconcile also keeps a tracked series as the canonical one
		// when it re-clusters.
		if _, err := q.Exec(
			`UPDATE payment_series SET status='tracked', clean_name=(SELECT name FROM tracked_items WHERE id=$2), updated_at=now() WHERE id=$1`,
			seriesID.UUID, itemID,
		); err != nil {
			return err
		}
	}
	return ApplyRules(q, userID, today)
}

// RemoveRule stops the item following something. Charges it already owns
// stay in its history: they happened. Returns the bill's series, if it was
// one, so the caller can put it back among suggestions.
func RemoveRule(q Querier, userID, itemID, ruleID uuid.UUID) (uuid.NullUUID, error) {
	var seriesID uuid.NullUUID
	err := q.QueryRow(
		`DELETE FROM item_rules WHERE id=$1 AND item_id=$2 AND user_id=$3 RETURNING series_id`,
		ruleID, itemID, userID,
	).Scan(&seriesID)
	if err == sql.ErrNoRows {
		return uuid.NullUUID{}, ErrRuleNotFound
	}
	return seriesID, err
}

// AssignCharges puts specific charges on an item by hand. A charge another
// item owns moves here: picking it by hand beats any rule.
func AssignCharges(q Querier, userID, itemID uuid.UUID, transactionIDs []uuid.UUID, today time.Time) error {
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
			`UPDATE item_events SET transaction_id=$2 WHERE id = (
			   SELECT e.id FROM item_events e, bank_transactions t
			   WHERE e.item_id=$1 AND t.id=$2 AND e.transaction_id IS NULL
			     AND e.occurred_at=t.booking_date AND e.price=abs(t.amount) AND e.currency=t.currency
			   LIMIT 1)`,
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
			 FROM tracked_items ti, bank_transactions t WHERE ti.id=$1 AND t.id=$2`,
			itemID, txID,
		); err != nil {
			return err
		}
	}
	for id := range affected {
		if err := refreshFromCharges(q, id, today); err != nil {
			return err
		}
	}
	return nil
}

// RemoveCharge takes a charge off an item. If one of the item's rules
// matches it, an exclusion keeps the rule from putting it back.
func RemoveCharge(q Querier, userID, itemID, eventID uuid.UUID, today time.Time) error {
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
	return refreshFromCharges(q, itemID, today)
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
// rhythm follows the bank's measured one, and dates follow the history.
func refreshFromCharges(q Querier, itemID uuid.UUID, today time.Time) error {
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

	var intervalDays int
	var billInterval sql.NullFloat64
	if err := q.QueryRow(
		`SELECT cs.interval_days,
		        (SELECT ps.avg_interval_days FROM item_rules r JOIN payment_series ps ON ps.id = r.series_id
		         WHERE r.item_id = cs.item_id LIMIT 1)
		 FROM item_cadence_schedules cs WHERE cs.item_id=$1`,
		itemID,
	).Scan(&intervalDays, &billInterval); err != nil {
		return err
	}
	if billInterval.Valid && billInterval.Float64 >= 1 {
		intervalDays = int(math.Round(billInterval.Float64))
		if _, err := q.Exec(`UPDATE item_cadence_schedules SET interval_days=$1 WHERE item_id=$2`, intervalDays, itemID); err != nil {
			return err
		}
	}
	return RecomputeCadenceStats(q, itemID, intervalDays, today)
}

// FollowedSeries lists the bills an item follows, so the caller can put
// them back among suggestions after the item is deleted.
func FollowedSeries(q Querier, itemID uuid.UUID) ([]uuid.UUID, error) {
	rows, err := q.Query(`SELECT series_id FROM item_rules WHERE item_id=$1 AND series_id IS NOT NULL`, itemID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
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
