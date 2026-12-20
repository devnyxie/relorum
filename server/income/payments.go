package income

import (
	"time"

	"github.com/google/uuid"
)

// maxPaymentChoices caps the recurring payments offered as an income's
// source.
const maxPaymentChoices = 20

// Payment is a recurring payment in, as an income's source is shown.
type Payment struct {
	SeriesID uuid.UUID `json:"series_id"`
	// Payer as the bank or a known merchant names them.
	Payer string `json:"payer"`
	// TypicalAmount is the median of the last three payments.
	TypicalAmount float64 `json:"typical_amount"`
	Currency      string  `json:"currency"`
	LastPaid      string  `json:"last_paid"`
	PaidCount     int     `json:"paid_count"`
	// IncomeID is the income it already belongs to, if any.
	IncomeID *uuid.UUID `json:"income_id"`
}

// paymentSelect summarizes each of the user's recurring payments in that
// has booked credits; callers add their own filter and order.
const paymentSelect = `
	SELECT ps.id,
	       COALESCE(NULLIF(stats.named, ''), NULLIF(m.clean_name, ''), NULLIF(btrim(stats.counterparty), ''), 'Income'),
	       recent.typical, ps.currency, to_char(stats.last_paid, 'YYYY-MM-DD'), stats.n, l.income_source_id
	FROM payment_series ps
	LEFT JOIN merchants m ON m.id = ps.merchant_id
	LEFT JOIN income_source_series l ON l.series_id = ps.id
	CROSS JOIN LATERAL (
	  SELECT count(*) AS n, max(t.booking_date) AS last_paid,
	         (array_agg(t.counterparty_name ORDER BY t.booking_date DESC))[1] AS counterparty,
	         (array_agg(t.clean_merchant_name ORDER BY t.booking_date DESC) FILTER (WHERE t.title_source <> 'auto'))[1] AS named
	  FROM transactions t
	  WHERE t.series_id = ps.id AND t.credit_debit = 'CRDT' AND t.booking_date IS NOT NULL
	    AND (t.status IS NULL OR t.status IN ('', 'BOOK'))
	) stats
	CROSS JOIN LATERAL (
	  SELECT round(percentile_cont(0.5) WITHIN GROUP (ORDER BY r.amount)::numeric, 2)::float8 AS typical
	  FROM (
	    SELECT t.amount FROM transactions t
	    WHERE t.series_id = ps.id AND t.credit_debit = 'CRDT' AND t.booking_date IS NOT NULL
	      AND (t.status IS NULL OR t.status IN ('', 'BOOK'))
	    ORDER BY t.booking_date DESC LIMIT 3
	  ) r
	) recent
	WHERE ps.user_id = $1 AND ps.direction = 'CRDT' AND stats.n > 0`

// PaymentChoices are the recurring payments in that could be an income:
// paid within the suggestion window, biggest first.
func PaymentChoices(q Querier, userID uuid.UUID, today time.Time) ([]Payment, error) {
	return queryPayments(q, paymentSelect+`
		AND stats.last_paid >= $2::date
		ORDER BY recent.typical DESC, ps.id
		LIMIT $3`,
		userID, today.AddDate(0, 0, -suggestLookbackDays).Format(time.DateOnly), maxPaymentChoices)
}

// linkedPayments are the payments behind each of the user's incomes.
func linkedPayments(q Querier, userID uuid.UUID) (map[uuid.UUID][]Payment, error) {
	list, err := queryPayments(q, paymentSelect+`
		AND l.income_source_id IS NOT NULL
		ORDER BY stats.last_paid DESC, ps.id`, userID)
	if err != nil {
		return nil, err
	}
	out := map[uuid.UUID][]Payment{}
	for _, p := range list {
		out[*p.IncomeID] = append(out[*p.IncomeID], p)
	}
	return out, nil
}

func queryPayments(q Querier, query string, args ...any) ([]Payment, error) {
	rows, err := q.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Payment{}
	for rows.Next() {
		var p Payment
		var income uuid.NullUUID
		if err := rows.Scan(&p.SeriesID, &p.Payer, &p.TypicalAmount, &p.Currency, &p.LastPaid, &p.PaidCount, &income); err != nil {
			return nil, err
		}
		if income.Valid {
			p.IncomeID = &income.UUID
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// Dismiss records that these recurring payments aren't the user's pay.
func Dismiss(q Querier, userID uuid.UUID, seriesIDs []uuid.UUID) error {
	if len(seriesIDs) == 0 {
		return nil
	}
	_, err := q.Exec(
		`INSERT INTO income_suggestion_dismissals (user_id, series_id)
		 SELECT $1, ps.id FROM payment_series ps WHERE ps.user_id = $1 AND ps.id = ANY($2::uuid[])
		 ON CONFLICT DO NOTHING`,
		userID, uuidStrings(seriesIDs),
	)
	return err
}

func uuidStrings(ids []uuid.UUID) []string {
	out := make([]string, len(ids))
	for i, id := range ids {
		out[i] = id.String()
	}
	return out
}
