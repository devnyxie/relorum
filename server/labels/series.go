package labels

import (
	"database/sql"

	"github.com/google/uuid"
)

// LabelSeries labels a recurring payment the app found, from the
// suggestions: a rule for its payee at what it has charged, so its past
// payments and the next ones all take the label. False when the user has
// no such series.
func LabelSeries(db *sql.DB, userID, seriesID uuid.UUID, edit Edit) (bool, error) {
	tx, err := db.Begin()
	if err != nil {
		return false, err
	}
	defer tx.Rollback()

	var d draft
	var lo, hi sql.NullFloat64
	err = tx.QueryRow(
		`SELECT ps.merchant_id, CASE WHEN ps.merchant_id IS NULL THEN ps.fingerprint END,
		        CASE WHEN ps.merchant_id IS NULL THEN ps.account_id END, ps.direction, ps.currency,
		        min(abs(t.amount)), max(abs(t.amount))
		 FROM payment_series ps LEFT JOIN transactions t ON t.series_id = ps.id
		 WHERE ps.id = $1 AND ps.user_id = $2
		 GROUP BY ps.id`,
		seriesID, userID,
	).Scan(&d.merchantID, &d.fingerprint, &d.accountID, &d.direction, &d.currency, &lo, &hi)
	if err == sql.ErrNoRows {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if lo.Valid {
		d.min = sql.NullFloat64{Float64: round2(lo.Float64 * (1 - amountSlack)), Valid: true}
		d.max = sql.NullFloat64{Float64: round2(hi.Float64 * (1 + amountSlack)), Valid: true}
	} else {
		d.currency = sql.NullString{}
	}
	if _, _, _, _, err := saveRule(tx, userID, d, edit); err != nil {
		return false, err
	}
	if _, err := tx.Exec(
		`UPDATE payment_series SET status = 'categorized', updated_at = now() WHERE id = $1 AND status IN ('open', 'dismissed')`,
		seriesID,
	); err != nil {
		return false, err
	}
	if err := Apply(tx, userID); err != nil {
		return false, err
	}
	return true, tx.Commit()
}
