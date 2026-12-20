package labels

import (
	"database/sql"
	"errors"
	"time"

	"github.com/google/uuid"
)

var ErrRuleNotFound = errors.New("label rule not found")

// Rule is a label rule as the user manages it.
type Rule struct {
	ID uuid.UUID `json:"id"`
	// Who it follows: the merchant, or the bank's latest name for the payee.
	Payee string `json:"payee"`
	// The account it follows; empty for every account.
	Account   string   `json:"account"`
	Direction string   `json:"direction"`
	AmountMin *float64 `json:"amount_min"`
	AmountMax *float64 `json:"amount_max"`
	Currency  *string  `json:"currency"`
	Category  *string  `json:"category"`
	Title     *string  `json:"title"`
	// The payments it labels now.
	Payments  int       `json:"payments"`
	CreatedAt time.Time `json:"created_at"`
}

// Rules lists the user's label rules by payee.
func Rules(q Querier, userID uuid.UUID) ([]Rule, error) {
	rows, err := q.Query(
		`SELECT r.id,
		        COALESCE(NULLIF(m.clean_name, ''), latest.name, r.payee_fingerprint, ''),
		        COALESCE(NULLIF(a.name, ''), a.iban, ''),
		        r.direction, r.amount_min::float8, r.amount_max::float8, r.currency, r.category, r.title,
		        (SELECT count(*) FROM transactions t WHERE t.label_rule_id = r.id), r.created_at
		 FROM label_rules r
		 LEFT JOIN merchants m ON m.id = r.merchant_id
		 LEFT JOIN accounts a ON a.id = r.account_id
		 LEFT JOIN LATERAL (
		   SELECT COALESCE(NULLIF(t.auto_title, ''), NULLIF(btrim(t.counterparty_name), '')) AS name
		   FROM payment_series ps JOIN transactions t ON t.series_id = ps.id
		   WHERE r.payee_fingerprint IS NOT NULL AND ps.user_id = r.user_id AND ps.fingerprint = r.payee_fingerprint
		   ORDER BY t.booking_date DESC NULLS LAST LIMIT 1
		 ) latest ON true
		 WHERE r.user_id = $1
		 ORDER BY 2, r.amount_min NULLS FIRST, r.created_at`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	rules := []Rule{}
	for rows.Next() {
		var r Rule
		var min, max sql.NullFloat64
		var currency, category, title sql.NullString
		if err := rows.Scan(&r.ID, &r.Payee, &r.Account, &r.Direction, &min, &max, &currency, &category, &title, &r.Payments, &r.CreatedAt); err != nil {
			return nil, err
		}
		r.AmountMin, r.AmountMax = nullFloat(min), nullFloat(max)
		r.Currency, r.Category, r.Title = nullString(currency), nullString(category), nullString(title)
		rules = append(rules, r)
	}
	return rules, rows.Err()
}

func nullFloat(v sql.NullFloat64) *float64 {
	if !v.Valid {
		return nil
	}
	return &v.Float64
}

func nullString(v sql.NullString) *string {
	if !v.Valid {
		return nil
	}
	return &v.String
}

// UpdateRule sets the label rule ruleID gives: both halves, a nil one not
// set by it. The payments it labels take the new label; a half it no longer
// sets goes back to the categorizer's.
func UpdateRule(db *sql.DB, userID, ruleID uuid.UUID, edit Edit) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	res, err := tx.Exec(`UPDATE label_rules SET category = $3, title = $4 WHERE id = $1 AND user_id = $2`,
		ruleID, userID, edit.Category, edit.Title)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrRuleNotFound
	}
	if _, err := tx.Exec(
		`UPDATE transactions SET
		   category = CASE WHEN category_source <> 'rule' THEN category WHEN $2::text IS NOT NULL THEN $2 ELSE COALESCE(auto_category, category) END,
		   category_source = CASE WHEN category_source = 'rule' AND $2::text IS NULL THEN 'auto' ELSE category_source END,
		   clean_merchant_name = CASE WHEN title_source <> 'rule' THEN clean_merchant_name WHEN $3::text IS NOT NULL THEN $3 ELSE auto_title END,
		   title_source = CASE WHEN title_source = 'rule' AND $3::text IS NULL THEN 'auto' ELSE title_source END
		 WHERE label_rule_id = $1`,
		ruleID, edit.Category, edit.Title,
	); err != nil {
		return err
	}
	if err := detachRule(tx, ruleID, false); err != nil {
		return err
	}
	if err := Apply(tx, userID); err != nil {
		return err
	}
	return tx.Commit()
}

// DeleteRule stops ruleID labelling new payments. The ones it labelled go
// back to the categorizer's label, which a new rule can change again; with
// keep they hold its label as their own, out of any rule's reach.
func DeleteRule(db *sql.DB, userID, ruleID uuid.UUID, keep bool) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var owned bool
	if err := tx.QueryRow(`SELECT EXISTS (SELECT 1 FROM label_rules WHERE id = $1 AND user_id = $2)`, ruleID, userID).Scan(&owned); err != nil {
		return err
	}
	if !owned {
		return ErrRuleNotFound
	}
	if !keep {
		err = restoreRule(tx, ruleID)
	} else {
		_, err = tx.Exec(
			`UPDATE transactions SET
			   category_source = CASE WHEN category_source = 'rule' THEN 'manual' ELSE category_source END,
			   title_source = CASE WHEN title_source = 'rule' THEN 'manual' ELSE title_source END
			 WHERE label_rule_id = $1`, ruleID)
	}
	if err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM label_rules WHERE id = $1`, ruleID); err != nil {
		return err
	}
	if !keep {
		if err := Apply(tx, userID); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// restoreRule hands every payment ruleID labelled the categorizer's label
// back, and lets go of the rule.
func restoreRule(q Querier, ruleID uuid.UUID) error {
	if _, err := q.Exec(
		`UPDATE transactions SET
		   category = CASE WHEN category_source = 'rule' THEN COALESCE(auto_category, category) ELSE category END,
		   category_source = CASE WHEN category_source = 'rule' THEN 'auto' ELSE category_source END,
		   clean_merchant_name = CASE WHEN title_source = 'rule' THEN auto_title ELSE clean_merchant_name END,
		   title_source = CASE WHEN title_source = 'rule' THEN 'auto' ELSE title_source END
		 WHERE label_rule_id = $1`, ruleID); err != nil {
		return err
	}
	return detachRule(q, ruleID, true)
}

// detachRule clears ruleID from the payments it no longer labels in either
// half, or with all, from every payment.
func detachRule(q Querier, ruleID uuid.UUID, all bool) error {
	_, err := q.Exec(
		`UPDATE transactions SET label_rule_id = NULL
		 WHERE label_rule_id = $1 AND ($2 OR (category_source <> 'rule' AND title_source <> 'rule'))`,
		ruleID, all)
	return err
}
