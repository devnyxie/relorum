// Package refunds links money that came in to the purchase it paid back: a
// shop's refund, or someone covering the cost. The purchase keeps its
// category and date; spending counts what's left of it (the refunded_totals
// view).
package refunds

import (
	"database/sql"
	"errors"

	"github.com/google/uuid"
)

var (
	ErrNotFound    = errors.New("transaction not found")
	ErrDirection   = errors.New("a refund links money in to money out")
	ErrCurrency    = errors.New("both payments must be in the same currency")
	ErrNothingLeft = errors.New("nothing left to pay back")
)

type execer interface {
	Exec(query string, args ...any) (sql.Result, error)
}

type Service struct {
	DB *sql.DB
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
}

// Link marks one of the two transactions as paying back the other, in
// whichever order they're given, for as much as both have left.
func (s *Service) Link(userID, a, b uuid.UUID) error {
	tx, err := s.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := link(tx, userID, a, b, false); err != nil {
		return err
	}
	return tx.Commit()
}

// LinkLogged links money in that was logged, in this tx, as the purchase's
// refund: unlinking deletes it.
func LinkLogged(tx *sql.Tx, userID, credit, purchase uuid.UUID) error {
	return link(tx, userID, credit, purchase, true)
}

func link(tx *sql.Tx, userID, a, b uuid.UUID, logged bool) error {
	credit, purchase, err := lockPair(tx, userID, a, b)
	if err != nil {
		return err
	}
	res, err := tx.Exec(
		`INSERT INTO refunds (credit_id, purchase_id, amount, logged)
		 SELECT $1, $2, min(t.amount - COALESCE(r.amount, 0)), $3
		 FROM transactions t LEFT JOIN refunded_totals r ON r.transaction_id = t.id
		 WHERE t.id IN ($1, $2)
		 HAVING min(t.amount - COALESCE(r.amount, 0)) > 0
		 ON CONFLICT DO NOTHING`,
		credit, purchase, logged,
	)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNothingLeft
	}
	_, err = tx.Exec(`DELETE FROM refund_dismissals WHERE credit_id = $1 AND purchase_id = $2`, credit, purchase)
	return err
}

// lockPair locks both rows, so two links can't share out the same money,
// and says which is the credit.
func lockPair(tx *sql.Tx, userID, a, b uuid.UUID) (credit, purchase uuid.UUID, err error) {
	rows, err := tx.Query(
		`SELECT t.id, t.credit_debit, t.currency FROM transactions t JOIN accounts ac ON ac.id = t.account_id
		 WHERE t.id IN ($1, $2) AND ac.user_id = $3
		 ORDER BY t.id FOR UPDATE OF t`,
		a, b, userID,
	)
	if err != nil {
		return credit, purchase, err
	}
	defer rows.Close()
	var currencies []string
	for rows.Next() {
		var id uuid.UUID
		var direction, currency string
		if err := rows.Scan(&id, &direction, &currency); err != nil {
			return credit, purchase, err
		}
		if direction == "CRDT" {
			credit = id
		} else {
			purchase = id
		}
		currencies = append(currencies, currency)
	}
	switch {
	case rows.Err() != nil:
		return credit, purchase, rows.Err()
	case len(currencies) < 2:
		return credit, purchase, ErrNotFound
	case credit == uuid.Nil || purchase == uuid.Nil:
		return credit, purchase, ErrDirection
	case currencies[0] != currencies[1]:
		return credit, purchase, ErrCurrency
	}
	return credit, purchase, nil
}

// Unlink takes the two apart and remembers it (see LinkReferenced). Money in
// that was logged as the refund goes with it.
func (s *Service) Unlink(userID, a, b uuid.UUID) error {
	tx, err := s.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var credit, purchase uuid.UUID
	var logged bool
	err = tx.QueryRow(
		`DELETE FROM refunds r USING transactions t, accounts ac
		 WHERE ((r.credit_id = $1 AND r.purchase_id = $2) OR (r.credit_id = $2 AND r.purchase_id = $1))
		   AND t.id = r.purchase_id AND ac.id = t.account_id AND ac.user_id = $3
		 RETURNING r.credit_id, r.purchase_id, r.logged`,
		a, b, userID,
	).Scan(&credit, &purchase, &logged)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if logged {
		_, err = tx.Exec(`DELETE FROM transactions WHERE id = $1 AND account_kind = 'manual'`, credit)
	} else {
		_, err = tx.Exec(
			`INSERT INTO refund_dismissals (credit_id, purchase_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, credit, purchase)
	}
	if err != nil {
		return err
	}
	return tx.Commit()
}

// DropStale removes an edited transaction's links that its new direction,
// currency or amount no longer allows.
func DropStale(db execer, txID uuid.UUID) error {
	if _, err := db.Exec(
		`DELETE FROM untracked_refunds u USING transactions t, refunded_totals s
		 WHERE u.purchase_id = $1 AND t.id = $1 AND s.transaction_id = $1
		   AND (t.credit_debit <> 'DBIT' OR s.amount > t.amount)`,
		txID,
	); err != nil {
		return err
	}
	_, err := db.Exec(
		`DELETE FROM refunds r USING transactions c, transactions p
		 WHERE (r.credit_id = $1 OR r.purchase_id = $1) AND c.id = r.credit_id AND p.id = r.purchase_id
		   AND (c.credit_debit <> 'CRDT' OR p.credit_debit <> 'DBIT' OR c.currency <> p.currency
		     OR EXISTS (SELECT 1 FROM refunded_totals s JOIN transactions t ON t.id = s.transaction_id
		                WHERE s.transaction_id = $1 AND s.amount > t.amount))`,
		txID,
	)
	return err
}
