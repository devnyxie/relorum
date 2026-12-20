package labels

import (
	"database/sql"
	"errors"
	"fmt"

	"github.com/google/uuid"
)

// Edit is the new label; a nil half stays as it is.
type Edit struct {
	Category *string
	Title    *string
}

// Scope is which transactions an edit reaches besides the edited one:
// what Match takes, less Exclude. A row the user labelled by hand is left
// out too, unless it's in Overwrite. Future saves the match as a rule, so
// the payee's new payments are labelled the same way.
type Scope struct {
	Match     Match
	Exclude   []uuid.UUID
	Overwrite []uuid.UUID
	Future    bool
}

// handSQL is transaction t labelled by hand, in either half: one a wider
// relabel leaves alone unless picked. An entry kept by hand is typed, not
// relabelled, so none of those count.
func (t target) handSQL() string {
	if t.byName {
		return "false"
	}
	return "(t.category_source = 'manual' OR t.title_source = 'manual')"
}

type Result struct {
	Updated int `json:"updated"`
	// What Undo takes back; nil for an edit of one transaction.
	BatchID *uuid.UUID `json:"batch_id"`
}

var ErrBatchNotFound = errors.New("label batch not found")

// Relabel sets edit on txID and on what scope picks. The edited
// transaction and the ones picked with it are the user's choice, so they
// keep the label: by hand, or by the rule when Future made one. The ones
// left out keep theirs, pinned so the rule never relabels them.
func Relabel(db *sql.DB, userID, txID uuid.UUID, edit Edit, scope Scope) (Result, error) {
	tx, err := db.Begin()
	if err != nil {
		return Result{}, err
	}
	defer tx.Rollback()

	t, err := loadTarget(tx, userID, txID)
	if err != nil {
		return Result{}, err
	}
	if scope.Match == MatchOne {
		if _, err := relabelRows(tx, edit, sourceManual, uuid.NullUUID{}, "t.id = $5", txID); err != nil {
			return Result{}, err
		}
		return Result{Updated: 1}, tx.Commit()
	}
	if !t.hasPayee {
		return Result{}, ErrNoPayee
	}

	if t.byName {
		scope.Future = false
	}
	batchID := uuid.New()
	var ruleID uuid.NullUUID
	source := sourceManual
	if scope.Future {
		id, created, prevCategory, prevTitle, err := saveRule(tx, userID, t.draft(scope.Match), edit)
		if err != nil {
			return Result{}, err
		}
		ruleID, source = uuid.NullUUID{UUID: id, Valid: true}, sourceRule
		_, err = tx.Exec(
			`INSERT INTO label_batches (id, user_id, rule_id, rule_created, rule_prev_category, rule_prev_title) VALUES ($1,$2,$3,$4,$5,$6)`,
			batchID, userID, id, created, prevCategory, prevTitle)
		if err != nil {
			return Result{}, err
		}
	} else if _, err := tx.Exec(`INSERT INTO label_batches (id, user_id) VALUES ($1,$2)`, batchID, userID); err != nil {
		return Result{}, err
	}

	from, args := t.matchingFrom(scope.Match)
	n := len(args) + 2
	if _, err := tx.Exec(
		fmt.Sprintf(`INSERT INTO label_batch_rows (batch_id, transaction_id, picked, prev_category, prev_category_source, prev_title, prev_title_source, prev_label_rule_id)
		 SELECT $%[1]d::uuid, t.id,
		        t.id = $%[2]d::uuid OR (NOT t.id = ANY($%[3]d::uuid[]) AND (NOT `+t.handSQL()+` OR t.id = ANY($%[4]d::uuid[]))),
		        t.category, t.category_source, t.clean_merchant_name, t.title_source, t.label_rule_id
		 FROM transactions t
		 WHERE t.id = $%[2]d::uuid OR t.id IN (SELECT t.id %[5]s)`, n, n+1, n+2, n+3, from),
		append(append([]any{userID}, args...), batchID, txID, uuidStrings(scope.Exclude), uuidStrings(scope.Overwrite))...,
	); err != nil {
		return Result{}, err
	}

	updated, err := relabelRows(tx, edit, source, ruleID, "t.id IN (SELECT transaction_id FROM label_batch_rows WHERE batch_id = $5 AND picked)", batchID)
	if err != nil {
		return Result{}, err
	}
	if scope.Future {
		if err := pinRows(tx, edit, "t.id IN (SELECT transaction_id FROM label_batch_rows WHERE batch_id = $3 AND NOT picked)", batchID); err != nil {
			return Result{}, err
		}
	}
	return Result{Updated: updated, BatchID: &batchID}, tx.Commit()
}

func uuidStrings(ids []uuid.UUID) []string {
	out := make([]string, len(ids))
	for i, id := range ids {
		out[i] = id.String()
	}
	return out
}

// relabelRows sets edit on the rows where says, from source; rule is the
// rule labelling them, or none. A row keeps its rule for the half the edit
// leaves alone. where's parameters start at $5. Returns how many it set.
func relabelRows(q Querier, edit Edit, source string, rule uuid.NullUUID, where string, args ...any) (int, error) {
	res, err := q.Exec(
		`UPDATE transactions t SET
		   category = COALESCE($1, t.category),
		   category_source = CASE WHEN $1::text IS NOT NULL THEN $3 ELSE t.category_source END,
		   clean_merchant_name = COALESCE($2, t.clean_merchant_name),
		   title_source = CASE WHEN $2::text IS NOT NULL THEN $3 ELSE t.title_source END,
		   label_rule_id = CASE
		     WHEN $4::uuid IS NOT NULL THEN $4::uuid
		     WHEN ($1::text IS NULL AND t.category_source = 'rule') OR ($2::text IS NULL AND t.title_source = 'rule') THEN t.label_rule_id
		   END
		 WHERE `+where,
		append([]any{edit.Category, edit.Title, source, rule}, args...)...,
	)
	if err != nil {
		return 0, err
	}
	n, err := res.RowsAffected()
	return int(n), err
}

// pinRows keeps the edited halves of the rows where says as they are, by
// hand. where's parameters start at $3.
func pinRows(q Querier, edit Edit, where string, args ...any) error {
	_, err := q.Exec(
		`UPDATE transactions t SET
		   category_source = CASE WHEN $1 THEN 'manual' ELSE t.category_source END,
		   title_source = CASE WHEN $2 THEN 'manual' ELSE t.title_source END,
		   label_rule_id = CASE
		     WHEN (NOT $1 AND t.category_source = 'rule') OR (NOT $2 AND t.title_source = 'rule') THEN t.label_rule_id
		   END
		 WHERE `+where,
		append([]any{edit.Category != nil, edit.Title != nil}, args...)...,
	)
	return err
}

// saveRule makes the draft a rule labelling with edit, or adds edit to the
// rule already there, returning that rule's label before.
func saveRule(q Querier, userID uuid.UUID, d draft, edit Edit) (id uuid.UUID, created bool, prevCategory, prevTitle sql.NullString, err error) {
	rel, args := d.sql(2)
	err = q.QueryRow(
		`SELECT l.id, l.category, l.title FROM label_rules l, `+rel+`
		 WHERE l.user_id = $1
		   AND l.merchant_id IS NOT DISTINCT FROM r.merchant_id AND l.payee_fingerprint IS NOT DISTINCT FROM r.payee_fingerprint
		   AND l.account_id IS NOT DISTINCT FROM r.account_id AND l.direction = r.direction
		   AND l.currency IS NOT DISTINCT FROM r.currency
		   AND l.amount_min IS NOT DISTINCT FROM r.amount_min AND l.amount_max IS NOT DISTINCT FROM r.amount_max
		 FOR UPDATE OF l`,
		append([]any{userID}, args...)...,
	).Scan(&id, &prevCategory, &prevTitle)
	if err == nil {
		_, err = q.Exec(`UPDATE label_rules SET category = COALESCE($2, category), title = COALESCE($3, title) WHERE id = $1`,
			id, edit.Category, edit.Title)
		return id, false, prevCategory, prevTitle, err
	}
	if err != sql.ErrNoRows {
		return id, false, prevCategory, prevTitle, err
	}
	err = q.QueryRow(
		`INSERT INTO label_rules (user_id, merchant_id, payee_fingerprint, account_id, direction, currency, amount_min, amount_max, category, title)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
		userID, d.merchantID, d.fingerprint, d.accountID, d.direction, d.currency, d.min, d.max, edit.Category, edit.Title,
	).Scan(&id)
	return id, true, prevCategory, prevTitle, err
}

// Undo puts back every row a relabel changed and the rule it made or
// changed. Payments the rule labelled since go back to the categorizer's
// label.
func Undo(db *sql.DB, userID, batchID uuid.UUID) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var ruleID uuid.NullUUID
	var created bool
	var prevCategory, prevTitle sql.NullString
	err = tx.QueryRow(
		`SELECT rule_id, rule_created, rule_prev_category, rule_prev_title FROM label_batches WHERE id = $1 AND user_id = $2 FOR UPDATE`,
		batchID, userID,
	).Scan(&ruleID, &created, &prevCategory, &prevTitle)
	if err == sql.ErrNoRows {
		return ErrBatchNotFound
	}
	if err != nil {
		return err
	}

	if _, err := tx.Exec(
		`UPDATE transactions t SET
		   category = b.prev_category, category_source = b.prev_category_source,
		   clean_merchant_name = b.prev_title, title_source = b.prev_title_source,
		   label_rule_id = (SELECT id FROM label_rules WHERE id = b.prev_label_rule_id)
		 FROM label_batch_rows b WHERE b.batch_id = $1 AND t.id = b.transaction_id`,
		batchID,
	); err != nil {
		return err
	}
	if ruleID.Valid && created {
		if err := restoreRule(tx, ruleID.UUID); err != nil {
			return err
		}
		if _, err := tx.Exec(`DELETE FROM label_rules WHERE id = $1`, ruleID.UUID); err != nil {
			return err
		}
	} else if ruleID.Valid {
		if _, err := tx.Exec(`UPDATE label_rules SET category = $2, title = $3 WHERE id = $1`, ruleID.UUID, prevCategory, prevTitle); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(`DELETE FROM label_batches WHERE id = $1`, batchID); err != nil {
		return err
	}
	return tx.Commit()
}
