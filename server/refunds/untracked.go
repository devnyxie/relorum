package refunds

import (
	"time"

	"github.com/google/uuid"
)

// AddUntracked records that a purchase was paid back in money no account
// here holds, for up to what's left of it.
func (s *Service) AddUntracked(userID, purchaseID uuid.UUID, amount float64, receivedOn time.Time) error {
	tx, err := s.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec(`SELECT 1 FROM transactions WHERE id = $1 FOR UPDATE`, purchaseID); err != nil {
		return err
	}
	res, err := tx.Exec(
		`INSERT INTO untracked_refunds (purchase_id, amount, received_on)
		 SELECT t.id, LEAST($3::numeric, t.amount - COALESCE(r.amount, 0)), $4
		 FROM transactions t JOIN accounts a ON a.id = t.account_id
		 LEFT JOIN refunded_totals r ON r.transaction_id = t.id
		 WHERE t.id = $1 AND a.user_id = $2 AND t.credit_debit = 'DBIT' AND t.amount > COALESCE(r.amount, 0)`,
		purchaseID, userID, amount, receivedOn,
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNothingLeft
	}
	return tx.Commit()
}

// RemoveUntracked undoes AddUntracked.
func (s *Service) RemoveUntracked(userID, purchaseID, id uuid.UUID) error {
	res, err := s.DB.Exec(
		`DELETE FROM untracked_refunds u USING transactions t, accounts a
		 WHERE u.id = $1 AND u.purchase_id = $2 AND t.id = u.purchase_id AND a.id = t.account_id AND a.user_id = $3`,
		id, purchaseID, userID,
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}
