// Package labels names and categorizes transactions beyond the one the
// user edits: the similar payments they pick to relabel with it, and the
// label rules (00078_label_rules.sql) that keep labelling a payee's new
// payments the same way.
package labels

import (
	"database/sql"
	"fmt"

	"github.com/devnyxie/relorum/payee"
	"github.com/google/uuid"
)

type Querier interface {
	Exec(query string, args ...any) (sql.Result, error)
	Query(query string, args ...any) (*sql.Rows, error)
	QueryRow(query string, args ...any) *sql.Row
}

// Where a transaction's category or title came from; each overrides the
// one before it.
const (
	sourceAuto   = "auto"
	sourceRule   = "rule"
	sourceManual = "manual"
)

// Slack around an amount, so a few groszy of rounding or a small price
// change still count as the same price.
const amountSlack = 0.05

// matchSQL is transaction t, in series ps, being what rule r labels. r may
// be a label_rules row or a draft shaped like one.
func matchSQL(r, t, ps string) string {
	return payee.Of(r, ps) + " AND " + payee.OnAccount(r, t) + " AND " + payee.InRange(r, t) +
		fmt.Sprintf(" AND %[2]s.credit_debit = %[1]s.direction AND (%[1]s.currency IS NULL OR %[2]s.currency = %[1]s.currency)", r, t)
}

// specificSQL orders r's rules most specific first: a narrower amount range,
// then one account over every account, then the newest.
func specificSQL(r string) string {
	return fmt.Sprintf("%[1]s.amount_max - %[1]s.amount_min ASC NULLS LAST, %[1]s.account_id IS NULL, %[1]s.created_at DESC", r)
}

// draft is a rule not saved yet: the payments one would label.
type draft struct {
	merchantID  uuid.NullUUID
	fingerprint sql.NullString
	accountID   uuid.NullUUID
	direction   string
	currency    sql.NullString
	min, max    sql.NullFloat64
}

// sql is the draft as a one-row relation named r, its parameters numbered
// from first.
func (d draft) sql(first int) (string, []any) {
	return fmt.Sprintf(`(SELECT $%d::uuid AS merchant_id, $%d::text AS payee_fingerprint, $%d::uuid AS account_id,
		$%d::varchar AS direction, $%d::varchar AS currency, $%d::numeric AS amount_min, $%d::numeric AS amount_max) r`,
			first, first+1, first+2, first+3, first+4, first+5, first+6),
		[]any{d.merchantID, d.fingerprint, d.accountID, d.direction, d.currency, d.min, d.max}
}

// Apply labels the user's transactions by their rules: each takes its most
// specific rule's category and title, unless the user set that half by
// hand. Rows whose rule no longer matches keep the label it gave them.
func Apply(q Querier, userID uuid.UUID) error {
	_, err := q.Exec(
		`WITH best AS (
		   SELECT DISTINCT ON (t.id) t.id, r.id AS rule_id, r.category, r.title
		   FROM transactions t
		   JOIN payment_series ps ON ps.id = t.series_id AND ps.user_id = $1
		   JOIN label_rules r ON r.user_id = $1 AND `+matchSQL("r", "t", "ps")+`
		   WHERE t.category_source <> 'manual' OR t.title_source <> 'manual'
		   ORDER BY t.id, `+specificSQL("r")+`
		 ), labelled AS (
		   SELECT t.id, b.rule_id,
		          b.category IS NOT NULL AND t.category_source <> 'manual' AS takes_category,
		          b.title IS NOT NULL AND t.title_source <> 'manual' AS takes_title,
		          b.category, b.title
		   FROM best b JOIN transactions t ON t.id = b.id
		 )
		 UPDATE transactions t SET
		   category = CASE WHEN l.takes_category THEN l.category ELSE t.category END,
		   category_source = CASE WHEN l.takes_category THEN 'rule' ELSE t.category_source END,
		   clean_merchant_name = CASE WHEN l.takes_title THEN l.title ELSE t.clean_merchant_name END,
		   title_source = CASE WHEN l.takes_title THEN 'rule' ELSE t.title_source END,
		   label_rule_id = l.rule_id
		 FROM labelled l
		 WHERE t.id = l.id AND (l.takes_category OR l.takes_title)
		   AND (t.label_rule_id IS DISTINCT FROM l.rule_id
		     OR (l.takes_category AND (t.category IS DISTINCT FROM l.category OR t.category_source <> 'rule'))
		     OR (l.takes_title AND (t.clean_merchant_name IS DISTINCT FROM l.title OR t.title_source <> 'rule')))`,
		userID,
	)
	return err
}
