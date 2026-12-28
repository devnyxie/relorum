package refunds

import (
	"database/sql"
	"errors"
	"math"
	"strings"

	"github.com/google/uuid"
)

const maxCandidates = 50

// Kind is what undoing a link does.
type Kind string

const (
	// KindPayment: a transaction of its own; only the link goes.
	KindPayment Kind = "payment"
	// KindLogged: logged as this refund; it goes too.
	KindLogged Kind = "logged"
	// KindUntracked: no transaction, just the amount (untracked_refunds).
	KindUntracked Kind = "untracked"
)

// Payment is a transaction as the refund picker lists it.
type Payment struct {
	ID       uuid.UUID `json:"id"`
	Name     string    `json:"name"`
	Date     string    `json:"date"`
	Currency string    `json:"currency"`
	// Amount is what the link covers, or for a candidate what's left of it.
	Amount string `json:"amount"`
	Kind   Kind   `json:"kind"`
}

// Candidate is a payment that could be the other side of a refund.
type Candidate struct {
	Payment
	match Match
	gap   float64
}

// Refunds is what a transaction is linked to.
type Refunds struct {
	Links []Payment `json:"links"`
	// Left is what the links don't cover.
	Left string `json:"left"`
	// Suggestion is the likeliest other side, when one looks right.
	Suggestion *Payment `json:"suggestion"`
}

const nameSQL = `COALESCE(NULLIF(ti.name, ''), NULLIF(t.clean_merchant_name, ''), NULLIF(t.counterparty_name, ''), t.description, '')`

const itemJoin = `LEFT JOIN item_events ie ON ie.transaction_id = t.id LEFT JOIN tracked_items ti ON ti.id = ie.item_id`

// Of reads a transaction's links and, while some of it is uncovered, the
// likeliest payment to link next.
func (s *Service) Of(userID, txID uuid.UUID) (Refunds, error) {
	out := Refunds{Links: []Payment{}}
	var open bool
	err := s.DB.QueryRow(
		`SELECT (t.amount - COALESCE(r.amount, 0))::text, t.amount > COALESCE(r.amount, 0)
		 FROM transactions t JOIN accounts a ON a.id = t.account_id
		 LEFT JOIN refunded_totals r ON r.transaction_id = t.id
		 WHERE t.id = $1 AND a.user_id = $2`,
		txID, userID,
	).Scan(&out.Left, &open)
	if errors.Is(err, sql.ErrNoRows) {
		return out, ErrNotFound
	}
	if err != nil {
		return out, err
	}

	rows, err := s.DB.Query(
		`SELECT t.id, `+nameSQL+`, COALESCE(t.booking_date::text, '') AS day, t.currency, r.amount::text,
		        CASE WHEN r.logged THEN 'logged' ELSE 'payment' END
		 FROM refunds r
		 JOIN transactions t ON t.id = CASE WHEN r.credit_id = $1 THEN r.purchase_id ELSE r.credit_id END
		 `+itemJoin+`
		 WHERE r.credit_id = $1 OR r.purchase_id = $1
		 UNION ALL
		 SELECT u.id, '', u.received_on::text, t.currency, u.amount::text, 'untracked'
		 FROM untracked_refunds u JOIN transactions t ON t.id = u.purchase_id
		 WHERE u.purchase_id = $1
		 ORDER BY day, 1`, txID,
	)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var p Payment
		if err := rows.Scan(&p.ID, &p.Name, &p.Date, &p.Currency, &p.Amount, &p.Kind); err != nil {
			return out, err
		}
		out.Links = append(out.Links, p)
	}
	if err := rows.Err(); err != nil || !open {
		return out, err
	}
	found, err := s.Candidates(userID, txID, "")
	if err != nil {
		return out, err
	}
	if len(found) > 0 && found[0].match != NoMatch {
		out.Suggestion = &found[0].Payment
	}
	return out, nil
}

// Candidates are the payments the transaction could be linked to, likeliest
// first; query narrows them by name or note.
func (s *Service) Candidates(userID, txID uuid.UUID, query string) ([]Candidate, error) {
	var self side
	var direction, currency string
	err := s.DB.QueryRow(
		`SELECT t.booking_date, t.amount - COALESCE(r.amount, 0), COALESCE(t.counterparty_name, ''), COALESCE(t.clean_merchant_name, ''),
		        COALESCE(t.description, ''), COALESCE(t.category, ''), t.credit_debit, t.currency
		 FROM transactions t JOIN accounts a ON a.id = t.account_id
		 LEFT JOIN refunded_totals r ON r.transaction_id = t.id
		 WHERE t.id = $1 AND a.user_id = $2 AND t.booking_date IS NOT NULL`,
		txID, userID,
	).Scan(&self.date, &self.amount, &self.payee, &self.name, &self.description, &self.category, &direction, &currency)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}

	from, to := self.date.AddDate(0, 0, -coveredBeforeDays), self.date.AddDate(0, 0, refundedAfterDays)
	if direction == "CRDT" {
		from, to = self.date.AddDate(0, 0, -refundedAfterDays), self.date.AddDate(0, 0, coveredBeforeDays)
	}
	like := "%" + strings.NewReplacer(`\`, `\\`, "%", `\%`, "_", `\_`).Replace(strings.TrimSpace(query)) + "%"
	rows, err := s.DB.Query(
		`SELECT t.id, `+nameSQL+`, t.booking_date, t.currency, (t.amount - COALESCE(r.amount, 0))::text,
		        t.amount - COALESCE(r.amount, 0), COALESCE(t.counterparty_name, ''), COALESCE(t.clean_merchant_name, ''),
		        COALESCE(t.description, ''), COALESCE(t.category, '')
		 FROM transactions t JOIN accounts a ON a.id = t.account_id
		 LEFT JOIN refunded_totals r ON r.transaction_id = t.id
		 LEFT JOIN transaction_notes n ON n.transaction_id = t.id
		 `+itemJoin+`
		 WHERE a.user_id = $1 AND t.credit_debit <> $2 AND t.currency = $3
		   AND t.booking_date BETWEEN $4 AND $5 AND t.amount > COALESCE(r.amount, 0)
		   AND NOT EXISTS (SELECT 1 FROM refunds l
		                   WHERE (l.credit_id = t.id AND l.purchase_id = $6) OR (l.credit_id = $6 AND l.purchase_id = t.id))
		   AND concat_ws(' ', ti.name, t.clean_merchant_name, t.counterparty_name, t.description, n.body) ILIKE $7`,
		userID, direction, currency, from, to, txID, like,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	found := []Candidate{}
	for rows.Next() {
		var c Candidate
		var other side
		if err := rows.Scan(&c.ID, &c.Name, &other.date, &c.Currency, &c.Amount,
			&other.amount, &other.payee, &other.name, &other.description, &other.category); err != nil {
			return nil, err
		}
		c.Kind = KindPayment
		c.Date = other.date.Format("2006-01-02")
		c.gap = math.Abs(other.date.Sub(self.date).Hours())
		if direction == "CRDT" {
			c.match = matchOf(self, other)
		} else {
			c.match = matchOf(other, self)
		}
		found = append(found, c)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	rank(found)
	return found[:min(len(found), maxCandidates)], nil
}
