package refunds

import (
	"errors"

	"github.com/google/uuid"
)

// LinkReferenced links the refunds whose bank text names the payment they
// refund; for every user when userID is not Valid. Safe to run again: it
// leaves alone credits already linked and pairs the user took apart.
func (s *Service) LinkReferenced(userID uuid.NullUUID) error {
	rows, err := s.DB.Query(
		`SELECT a.user_id, c.id, c.description, p.id, p.description
		 FROM transactions c
		 JOIN accounts a ON a.id = c.account_id
		 JOIN transactions p ON p.account_id = c.account_id AND p.credit_debit = 'DBIT' AND p.currency = c.currency
		   AND strpos(p.description, substring(c.description FROM 'do transakcji (ref:[0-9]+)')) > 0
		 WHERE c.credit_debit = 'CRDT' AND c.description LIKE '%do transakcji ref:%'
		   AND ($1::uuid IS NULL OR a.user_id = $1)
		   AND NOT EXISTS (SELECT 1 FROM refunds r WHERE r.credit_id = c.id)
		   AND NOT EXISTS (SELECT 1 FROM refund_dismissals d WHERE d.credit_id = c.id AND d.purchase_id = p.id)
		 ORDER BY c.booking_date, c.id`,
		userID,
	)
	if err != nil {
		return err
	}
	defer rows.Close()
	type pair struct{ user, credit, purchase uuid.UUID }
	var pairs []pair
	for rows.Next() {
		var p pair
		var creditText, purchaseText string
		if err := rows.Scan(&p.user, &p.credit, &creditText, &p.purchase, &purchaseText); err != nil {
			return err
		}
		if references(creditText, purchaseText) {
			pairs = append(pairs, p)
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	rows.Close()
	for _, p := range pairs {
		if err := s.Link(p.user, p.credit, p.purchase); err != nil && !errors.Is(err, ErrNothingLeft) {
			return err
		}
	}
	return nil
}
