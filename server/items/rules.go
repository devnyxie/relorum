package items

import (
	"database/sql"
	"errors"
	"fmt"
	"sort"
	"strconv"
	"time"

	"github.com/devnyxie/relorum/payee"
	"github.com/google/uuid"
)

// An item follows a payee at the bank: a merchant, or the bank's name for
// one (a series fingerprint) when no merchant is known. A range narrows it
// to one thing the payee charges for; check_each makes every new charge ask
// until enough yeses in a row. See 00075_payee_rules.sql.

const (
	// Yeses in a row before a checked payee links on its own.
	confirmAfter = 3
	// A charge left unanswered this long stops asking.
	askWindowDays = 45
)

// Rule is what an item follows at the bank, as shown on the item.
type Rule struct {
	ID    uuid.UUID `json:"id"`
	Payee string    `json:"payee"`
	// The amounts it takes, in Currency; nil for anything from the payee.
	AmountMin *float64 `json:"amountMin"`
	AmountMax *float64 `json:"amountMax"`
	Currency  string   `json:"currency"`
	// Asks about each new charge; Settled once enough were confirmed.
	CheckEach  bool `json:"checkEach"`
	Settled    bool `json:"settled"`
	AskOutside bool `json:"askOutside"`
	// Learned from charges, with slack around them; false once the user
	// set the amounts, which are then exact.
	Learned bool `json:"learned"`
	// Account is whose charges it follows; nil for every account.
	Account *RuleAccount `json:"account"`
}

// TakesEverything is a rule like a shop's: every charge, no questions.
func (r Rule) TakesEverything() bool {
	return r.AmountMin == nil && !r.CheckEach
}

type RuleAccount struct {
	Name string `json:"name"`
	// The bank's name: the user's own for it, else the bank's.
	Bank string `json:"bank"`
}

// ChargeQuestion is a charge from a followed payee the item won't take on
// its own: the user says whether it belongs.
type ChargeQuestion struct {
	TransactionID uuid.UUID `json:"transactionId"`
	RuleID        uuid.UUID `json:"ruleId"`
	Date          string    `json:"date"`
	Amount        float64   `json:"amount"`
	Currency      string    `json:"currency"`
	Payee         string    `json:"payee"`
	// "check": the payee is still being checked; "amount": outside the
	// usual amount; "unusual": far from what the payee usually charges.
	Reason string `json:"reason"`
}

// SQL shared by every query over a rule's charges; r is the rule, ps a
// series, t a transaction, med the item's median charge (checked payees).
var (
	rulePayeeSQL   = payee.Of("r", "ps")
	ruleAccountSQL = payee.OnAccount("r", "t")
	ruleMedianSQL  = `LEFT JOIN LATERAL (
		SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY e.price) AS p
		FROM item_events e WHERE e.item_id = r.item_id AND e.transaction_id IS NOT NULL
	) med ON r.check_each`
	// What the rule takes without asking.
	ruleTakesSQL = `(CASE WHEN r.check_each
		THEN r.confirmed >= ` + strconv.Itoa(confirmAfter) + ` AND abs(t.amount) BETWEEN med.p * 0.5 AND med.p * 2
		ELSE ` + payee.InRange("r", "t") + ` END)`
	// Why a charge it doesn't take asks; NULL when it doesn't.
	ruleAsksSQL = `(CASE
		WHEN r.check_each AND r.confirmed < ` + strconv.Itoa(confirmAfter) + ` THEN 'check'
		WHEN r.check_each AND (med.p IS NULL OR abs(t.amount) NOT BETWEEN med.p * 0.5 AND med.p * 2) THEN 'unusual'
		WHEN NOT r.check_each AND r.amount_min IS NOT NULL AND r.ask_outside
		     AND abs(t.amount) NOT BETWEEN r.amount_min AND r.amount_max
		     AND abs(t.amount) BETWEEN r.amount_min * 0.5 AND r.amount_max * 2 THEN 'amount' END)`
	// Not on any item, and not turned down by this one.
	unclaimedSQL = `NOT EXISTS (SELECT 1 FROM item_events e WHERE e.transaction_id = t.id)
		AND NOT EXISTS (SELECT 1 FROM item_charge_exclusions x WHERE x.item_id = r.item_id AND x.transaction_id = t.id)`
)

type payeeRule struct {
	merchantID  uuid.NullUUID
	fingerprint sql.NullString
	accountID   uuid.NullUUID
	min, max    sql.NullFloat64
	checkEach   bool
	// The user set min and max: exact, never widened by slack.
	set bool
}

// learn sets the amounts the rule takes from the charges it starts with, or
// has it check each one when they have no usual amount.
func (r *payeeRule) learn(lo, hi, mean float64) {
	usual, ok := payee.Learn(lo, hi, mean)
	r.checkEach = !ok
	if ok {
		r.min = sql.NullFloat64{Float64: usual.Min, Valid: true}
		r.max = sql.NullFloat64{Float64: usual.Max, Valid: true}
	}
}

func amountRange(min, max sql.NullFloat64) *payee.Range {
	if !min.Valid {
		return nil
	}
	return &payee.Range{Min: min.Float64, Max: max.Float64}
}

// taken is whether a rule other than except already takes the same charges
// as rule: the same payee on the same accounts, at overlapping amounts.
func taken(q Querier, userID uuid.UUID, rule payeeRule, except uuid.NullUUID) (bool, error) {
	rows, err := q.Query(
		`SELECT r.amount_min, r.amount_max FROM item_rules r
		 WHERE r.user_id=$1 AND (r.merchant_id=$2 OR r.payee_fingerprint=$3)
		   AND r.account_id IS NOT DISTINCT FROM $4 AND r.id IS DISTINCT FROM $5`,
		userID, rule.merchantID, rule.fingerprint, rule.accountID, except,
	)
	if err != nil {
		return false, err
	}
	defer rows.Close()
	found := false
	for rows.Next() {
		var min, max sql.NullFloat64
		if err := rows.Scan(&min, &max); err != nil {
			return false, err
		}
		found = found || payee.Overlap(amountRange(min, max), amountRange(rule.min, rule.max))
	}
	return found, rows.Err()
}

// AddRule makes the item follow what source points at, then claims what
// it matches. A bill follows its payee at its usual amount, or checks each
// charge when it has none; a shop, or a bill with Whole, takes everything.
func AddRule(q Querier, userID, itemID uuid.UUID, source BankSource, today time.Time) error {
	if _, err := LoadOwned(q, userID, itemID); err != nil {
		return err
	}
	rule, err := ruleFor(q, userID, source)
	if err != nil {
		return err
	}
	if err := insertRule(q, userID, itemID, rule); err != nil {
		return err
	}
	// A bill followed though it has no usual amount asks about new
	// charges, but the ones the user just chose it by are answered.
	if rule.checkEach {
		chosen, err := scanIDs(q.Query(
			`SELECT t.id FROM transactions t WHERE t.series_id = $1 AND t.credit_debit = 'DBIT'
			   AND NOT EXISTS (SELECT 1 FROM item_events e WHERE e.transaction_id = t.id)`, source.SeriesID.UUID))
		if err != nil {
			return err
		}
		if len(chosen) > 0 {
			if err := AssignCharges(q, userID, itemID, chosen); err != nil {
				return err
			}
		}
	}
	// An item with no bank charges yet takes the currency its new source
	// charges in: binding a manual item to a bank prices it like the bank.
	// Its set price converts along; logged entries keep their own currency.
	currency, err := sourceCurrency(q, userID, source)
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
	return ApplyRules(q, userID)
}

func ruleFor(q Querier, userID uuid.UUID, source BankSource) (payeeRule, error) {
	if (source.AmountMin == nil) != (source.AmountMax == nil) {
		return payeeRule{}, ErrBadAmounts
	}
	rule, err := learnedRuleFor(q, userID, source)
	if err != nil || source.AmountMin == nil {
		return rule, err
	}
	lo, hi := round2(*source.AmountMin), round2(*source.AmountMax)
	if lo <= 0 || lo > hi {
		return rule, ErrBadAmounts
	}
	rule.min = sql.NullFloat64{Float64: lo, Valid: true}
	rule.max = sql.NullFloat64{Float64: hi, Valid: true}
	rule.checkEach, rule.set = false, true
	return rule, nil
}

func learnedRuleFor(q Querier, userID uuid.UUID, source BankSource) (payeeRule, error) {
	var rule payeeRule
	switch {
	case source.SeriesID.Valid:
		var lo, hi, mean sql.NullFloat64
		err := q.QueryRow(
			`SELECT ps.merchant_id, CASE WHEN ps.merchant_id IS NULL THEN ps.fingerprint END, ps.account_id,
			        min(abs(t.amount)), max(abs(t.amount)), COALESCE(avg(abs(t.amount)), ps.amount_mean)
			 FROM payment_series ps
			 LEFT JOIN transactions t ON t.series_id = ps.id AND t.credit_debit = 'DBIT'
			 WHERE ps.id = $1 AND ps.user_id = $2
			 GROUP BY ps.id`,
			source.SeriesID.UUID, userID,
		).Scan(&rule.merchantID, &rule.fingerprint, &rule.accountID, &lo, &hi, &mean)
		if err == sql.ErrNoRows {
			return rule, ErrRuleNotFound
		}
		if err != nil {
			return rule, err
		}
		if source.Whole {
			return rule, nil
		}
		if !lo.Valid {
			lo, hi = mean, mean
		}
		rule.learn(lo.Float64, hi.Float64, mean.Float64)
		return rule, nil
	case source.MerchantID.Valid:
		var owned bool
		if err := q.QueryRow(
			`SELECT EXISTS(SELECT 1 FROM payment_series WHERE merchant_id=$1 AND user_id=$2 AND ($3::uuid IS NULL OR account_id=$3))`,
			source.MerchantID.UUID, userID, source.AccountID,
		).Scan(&owned); err != nil {
			return rule, err
		}
		if !owned {
			return rule, ErrRuleNotFound
		}
		rule.merchantID, rule.accountID = source.MerchantID, source.AccountID
		return rule, nil
	}
	return rule, ErrRuleNotFound
}

// insertRule adds a rule unless another one already takes the same charges.
func insertRule(q Querier, userID, itemID uuid.UUID, rule payeeRule) error {
	if clash, err := taken(q, userID, rule, uuid.NullUUID{}); err != nil {
		return err
	} else if clash {
		return ErrRuleTaken
	}
	_, err := q.Exec(
		`INSERT INTO item_rules (item_id, user_id, merchant_id, payee_fingerprint, account_id, amount_min, amount_max, check_each, learned)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
		itemID, userID, rule.merchantID, rule.fingerprint, rule.accountID, rule.min, rule.max, rule.checkEach, !rule.set,
	)
	return err
}

// RemoveRule stops the item following something. Charges it already owns
// stay in its history: they happened.
func RemoveRule(q Querier, userID, itemID, ruleID uuid.UUID) error {
	res, err := q.Exec(`DELETE FROM item_rules WHERE id=$1 AND item_id=$2 AND user_id=$3`, ruleID, itemID, userID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrRuleNotFound
	}
	return syncTrackedSeries(q, userID)
}

// followPicked makes a bill fed only by picked charges, all from one payee,
// follow that payee once it has minCharges of them: picking a bill's charges
// means wanting the next ones.
func followPicked(q Querier, userID, itemID uuid.UUID, minCharges int) error {
	var rule payeeRule
	var n int
	var lo, hi, mean float64
	err := q.QueryRow(
		`SELECT min(ps.merchant_id::text)::uuid,
		        CASE WHEN bool_and(ps.merchant_id IS NULL) THEN min(ps.fingerprint) END,
		        CASE WHEN count(DISTINCT t.account_id) = 1 THEN min(t.account_id::text)::uuid END,
		        min(abs(t.amount)), max(abs(t.amount)), avg(abs(t.amount)), count(*)
		 FROM tracked_items ti
		 JOIN item_events e ON e.item_id = ti.id
		 JOIN transactions t ON t.id = e.transaction_id
		 JOIN payment_series ps ON ps.id = t.series_id
		 WHERE ti.id = $1 AND ti.type IN ('subscription', 'obligation')
		   AND NOT EXISTS (SELECT 1 FROM item_rules r WHERE r.item_id = ti.id)
		 HAVING count(DISTINCT COALESCE(ps.merchant_id::text, ps.fingerprint)) = 1`,
		itemID,
	).Scan(&rule.merchantID, &rule.fingerprint, &rule.accountID, &lo, &hi, &mean, &n)
	if err == sql.ErrNoRows || (err == nil && n < minCharges) {
		return nil
	}
	if err != nil {
		return err
	}
	rule.learn(lo, hi, mean)
	if err := insertRule(q, userID, itemID, rule); err == ErrRuleTaken {
		return nil
	} else if err != nil {
		return err
	}
	return ApplyRules(q, userID)
}

// AnswerCharge is the user's answer to a charge question. Yes puts the
// charge on the item and teaches the rule: a checked payee counts towards
// linking on its own, a new amount widens the range. No keeps it off for
// good, and a checked payee starts counting again.
func AnswerCharge(q Querier, userID, itemID, txID uuid.UUID, yes bool) error {
	if _, err := LoadOwned(q, userID, itemID); err != nil {
		return err
	}
	var ruleID uuid.UUID
	var checkEach bool
	var amount float64
	err := q.QueryRow(
		`SELECT r.id, r.check_each, abs(t.amount)
		 FROM item_rules r
		 JOIN payment_series ps ON ps.user_id = r.user_id AND `+rulePayeeSQL+`
		 JOIN transactions t ON t.series_id = ps.id
		 WHERE r.item_id = $1 AND r.user_id = $2 AND t.id = $3 AND t.credit_debit = 'DBIT' AND `+ruleAccountSQL+`
		 ORDER BY r.created_at LIMIT 1`,
		itemID, userID, txID,
	).Scan(&ruleID, &checkEach, &amount)
	if err == sql.ErrNoRows {
		return ErrChargeNotFound
	}
	if err != nil {
		return err
	}
	if !yes {
		if _, err := q.Exec(`INSERT INTO item_charge_exclusions (item_id, transaction_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, itemID, txID); err != nil {
			return err
		}
		_, err := q.Exec(`UPDATE item_rules SET confirmed = 0 WHERE id = $1 AND check_each`, ruleID)
		return err
	}
	usual := payee.Widen(amount, amount)
	if _, err := q.Exec(
		`UPDATE item_rules SET
		   confirmed = CASE WHEN check_each THEN confirmed + 1 ELSE confirmed END,
		   amount_min = CASE WHEN amount_min IS NULL THEN NULL
		     ELSE least(amount_min, CASE WHEN learned THEN $3::numeric ELSE $2::numeric END) END,
		   amount_max = CASE WHEN amount_max IS NULL THEN NULL
		     ELSE greatest(amount_max, CASE WHEN learned THEN $4::numeric ELSE $2::numeric END) END
		 WHERE id = $1`,
		ruleID, amount, usual.Min, usual.Max,
	); err != nil {
		return err
	}
	if err := AssignCharges(q, userID, itemID, []uuid.UUID{txID}); err != nil {
		return err
	}
	// The answer may settle a checked payee or widen a range: what it
	// takes now, it takes.
	return ApplyRules(q, userID)
}

// RuleEdit is what the user changes on a rule: the amounts it takes,
// exactly as given, and whether other amounts from the payee ask.
type RuleEdit struct {
	AmountMin, AmountMax *float64
	AskOutside           *bool
}

var ErrBadAmounts = errors.New("amounts must be positive, the lower one first")

// UpdateRule applies the user's edit and claims what the rule now takes.
// Charges already on the item stay: they were linked deliberately.
func UpdateRule(q Querier, userID, itemID, ruleID uuid.UUID, edit RuleEdit) error {
	var rule payeeRule
	err := q.QueryRow(
		`SELECT merchant_id, payee_fingerprint, account_id FROM item_rules WHERE id=$1 AND item_id=$2 AND user_id=$3`,
		ruleID, itemID, userID,
	).Scan(&rule.merchantID, &rule.fingerprint, &rule.accountID)
	if err == sql.ErrNoRows {
		return ErrRuleNotFound
	}
	if err != nil {
		return err
	}
	if (edit.AmountMin == nil) != (edit.AmountMax == nil) {
		return ErrBadAmounts
	}
	if edit.AmountMin != nil {
		lo, hi := round2(*edit.AmountMin), round2(*edit.AmountMax)
		if lo <= 0 || lo > hi {
			return ErrBadAmounts
		}
		rule.min, rule.max = sql.NullFloat64{Float64: lo, Valid: true}, sql.NullFloat64{Float64: hi, Valid: true}
		if clash, err := taken(q, userID, rule, uuid.NullUUID{UUID: ruleID, Valid: true}); err != nil {
			return err
		} else if clash {
			return ErrRuleTaken
		}
		if _, err := q.Exec(
			`UPDATE item_rules SET amount_min=$2, amount_max=$3, learned=false, check_each=false WHERE id=$1`,
			ruleID, lo, hi,
		); err != nil {
			return err
		}
	}
	if edit.AskOutside != nil {
		if _, err := q.Exec(`UPDATE item_rules SET ask_outside=$2 WHERE id=$1`, ruleID, *edit.AskOutside); err != nil {
			return err
		}
	}
	return ApplyRules(q, userID)
}

// syncTrackedSeries marks the series that feed a followed item as tracked,
// so they leave suggestions and reconcile keeps them, and puts back the
// ones that no longer do.
func syncTrackedSeries(q Querier, userID uuid.UUID) error {
	const feeds = `EXISTS (SELECT 1 FROM transactions t
		JOIN item_events e ON e.transaction_id = t.id
		JOIN item_rules r ON r.item_id = e.item_id
		WHERE t.series_id = ps.id)`
	if _, err := q.Exec(
		`UPDATE payment_series ps SET status = 'tracked', updated_at = now()
		 WHERE ps.user_id = $1 AND ps.status <> 'tracked' AND `+feeds, userID,
	); err != nil {
		return err
	}
	_, err := q.Exec(
		`UPDATE payment_series ps SET status = CASE WHEN EXISTS (SELECT 1 FROM transactions lt WHERE lt.series_id = ps.id AND lt.label_rule_id IS NOT NULL)
		   THEN 'categorized' ELSE 'open' END, updated_at = now()
		 WHERE ps.user_id = $1 AND ps.status = 'tracked' AND NOT `+feeds, userID,
	)
	return err
}

// loadRules names what each item follows.
func loadRules(q Querier, placeholders string, idArgs []any) (map[uuid.UUID][]Rule, error) {
	rows, err := q.Query(
		fmt.Sprintf(`SELECT r.item_id, r.id, COALESCE(m.clean_name, latest.name, r.payee_fingerprint, ''),
		        r.amount_min, r.amount_max, COALESCE(latest.currency, ''), r.check_each, r.confirmed >= %d, r.ask_outside, r.learned,
		        ba.id IS NOT NULL, COALESCE(NULLIF(ba.name, ''), ba.iban, ''), COALESCE(bc.custom_name, bc.aspsp_name, '')
		 FROM item_rules r
		 LEFT JOIN merchants m ON m.id = r.merchant_id
		 LEFT JOIN LATERAL (
		   SELECT NULLIF(ps.resolved_name, '') AS name, ps.currency FROM payment_series_resolved ps
		   WHERE ps.user_id = r.user_id AND %s AND (r.account_id IS NULL OR ps.account_id = r.account_id)
		   ORDER BY ps.last_seen DESC NULLS LAST LIMIT 1
		 ) latest ON true
		 LEFT JOIN accounts ba ON ba.id = r.account_id
		 LEFT JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE r.item_id IN (%s) ORDER BY r.created_at`, confirmAfter, rulePayeeSQL, placeholders),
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
		var lo, hi sql.NullFloat64
		var hasAccount bool
		var account RuleAccount
		if err := rows.Scan(&itemID, &rule.ID, &rule.Payee, &lo, &hi, &rule.Currency, &rule.CheckEach, &rule.Settled, &rule.AskOutside, &rule.Learned,
			&hasAccount, &account.Name, &account.Bank); err != nil {
			return nil, err
		}
		rule.AmountMin, rule.AmountMax = NullFloatPtr(lo), NullFloatPtr(hi)
		if hasAccount {
			rule.Account = &account
		}
		out[itemID] = append(out[itemID], rule)
	}
	return out, rows.Err()
}

// loadQuestions lists the recent charges each item's rules ask about.
func loadQuestions(q Querier, today time.Time, placeholders string, idArgs []any) (map[uuid.UUID][]ChargeQuestion, error) {
	rows, err := q.Query(
		fmt.Sprintf(`SELECT DISTINCT ON (r.item_id, t.id) r.item_id, t.id, r.id, t.booking_date, abs(t.amount), t.currency,
		        COALESCE(m.clean_name, NULLIF(ps.resolved_name, ''), t.counterparty_name, ''), %s
		 FROM item_rules r
		 JOIN payment_series_resolved ps ON ps.user_id = r.user_id AND %s
		 JOIN transactions t ON t.series_id = ps.id
		 JOIN accounts ba ON ba.id = t.account_id
		 LEFT JOIN merchants m ON m.id = ps.merchant_id
		 %s
		 WHERE r.item_id IN (%s) AND ba.user_id = r.user_id AND %s
		   AND t.credit_debit = 'DBIT' AND t.booking_date >= $%d::date - %d
		   AND %s AND %s IS NOT NULL
		 ORDER BY r.item_id, t.id, r.created_at`,
			ruleAsksSQL, rulePayeeSQL, ruleMedianSQL, placeholders, ruleAccountSQL,
			len(idArgs)+1, askWindowDays, unclaimedSQL, ruleAsksSQL),
		append(append([]any{}, idArgs...), today)...,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[uuid.UUID][]ChargeQuestion{}
	for rows.Next() {
		var itemID uuid.UUID
		var c ChargeQuestion
		var date time.Time
		if err := rows.Scan(&itemID, &c.TransactionID, &c.RuleID, &date, &c.Amount, &c.Currency, &c.Payee, &c.Reason); err != nil {
			return nil, err
		}
		c.Date = date.Format(time.DateOnly)
		out[itemID] = append(out[itemID], c)
	}
	for _, qs := range out {
		sort.Slice(qs, func(i, j int) bool { return qs[i].Date > qs[j].Date })
	}
	return out, rows.Err()
}

func round2(v float64) float64 {
	return float64(int64(v*100+0.5)) / 100
}
