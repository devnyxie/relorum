package income

import (
	"errors"

	"github.com/google/uuid"
)

// ErrInvalidCredit: an answer is about the user's own money in.
var ErrInvalidCredit = errors.New("not one of your payments in")

// Answer records what a credit was: the income's pay, or extra. Flexible
// asks when pay comes well before its date (server/flexible/paydays.go).
func Answer(q Querier, userID, incomeID, txnID uuid.UUID, isPay bool) error {
	res, err := q.Exec(`
		INSERT INTO income_pay_answers (transaction_id, income_source_id, user_id, is_pay)
		SELECT t.id, s.id, s.user_id, $4
		FROM transactions t
		JOIN accounts a ON a.id = t.account_id
		JOIN income_sources s ON s.id = $3 AND s.user_id = a.user_id
		WHERE t.id = $2 AND a.user_id = $1 AND t.credit_debit = 'CRDT'
		ON CONFLICT (transaction_id) DO UPDATE
		  SET income_source_id = EXCLUDED.income_source_id, user_id = EXCLUDED.user_id,
		      is_pay = EXCLUDED.is_pay, answered_at = now()`,
		userID, txnID, incomeID, isPay)
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil {
		return err
	} else if n == 0 {
		return ErrInvalidCredit
	}
	return nil
}
