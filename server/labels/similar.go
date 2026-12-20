package labels

import (
	"database/sql"
	"errors"
	"fmt"
	"math"

	"github.com/google/uuid"
)

// Match is how far a relabel reaches beyond the edited transaction.
type Match string

const (
	MatchOne Match = "one"
	// The payee's payments at about this one's price, in its currency.
	MatchAmount Match = "amount"
	// Everything from the payee, in either currency.
	MatchPayee Match = "payee"
)

func (m Match) Valid() bool {
	return m == MatchOne || m == MatchAmount || m == MatchPayee
}

var (
	ErrNotFound = errors.New("transaction not found")
	// Only a payee's payments can be matched: a manual entry, or one the
	// bank named too vaguely to group, has none.
	ErrNoPayee = errors.New("transaction has no payee to match")
)

// The shortest gap between a bill's charges, in days: monthly, give or take.
const billIntervalDays = 25

// target is the edited transaction and what its payee is.
type target struct {
	id          uuid.UUID
	accountID   uuid.UUID
	direction   string
	currency    string
	amount      float64
	merchantID  uuid.NullUUID
	fingerprint sql.NullString
	hasPayee    bool
	// An entry the user typed into an account they keep themselves: it has
	// no payee, so it's matched by its name, and never by a rule.
	byName bool
	name   string
	// Its series charges a steady amount, monthly or slower: a bill, not a
	// shop's usual basket.
	steady bool
	payee  string
}

func loadTarget(q Querier, userID, txID uuid.UUID) (target, error) {
	var t target
	var seriesID uuid.NullUUID
	err := q.QueryRow(
		`SELECT t.id, t.account_id, t.credit_debit, t.currency, abs(t.amount), ps.id, ps.merchant_id, ps.fingerprint,
		        t.account_kind = 'manual', lower(btrim(COALESCE(t.clean_merchant_name, ''))),
		        COALESCE(ps.occurrence_count >= 2 AND ps.amount_stddev <= abs(ps.amount_mean) * $3 AND ps.avg_interval_days >= $4, false),
		        COALESCE(NULLIF(m.clean_name, ''), NULLIF(t.clean_merchant_name, ''), NULLIF(btrim(t.counterparty_name), ''), '')
		 FROM transactions t
		 JOIN accounts a ON a.id = t.account_id AND a.user_id = $2
		 LEFT JOIN payment_series ps ON ps.id = t.series_id
		 LEFT JOIN merchants m ON m.id = ps.merchant_id
		 WHERE t.id = $1`,
		txID, userID, amountSlack, billIntervalDays,
	).Scan(&t.id, &t.accountID, &t.direction, &t.currency, &t.amount, &seriesID, &t.merchantID, &t.fingerprint, &t.byName, &t.name, &t.steady, &t.payee)
	if err == sql.ErrNoRows {
		return t, ErrNotFound
	}
	if err != nil {
		return t, err
	}
	t.byName = t.byName && t.name != ""
	t.hasPayee = t.byName || seriesID.Valid && (t.merchantID.Valid || t.fingerprint.String != "")
	if t.merchantID.Valid {
		t.fingerprint = sql.NullString{}
	}
	return t, nil
}

// draft is the rule match m would make from t. A known merchant is followed
// on every account; a name only the bank gave, on this one.
func (t target) draft(m Match) draft {
	d := draft{merchantID: t.merchantID, fingerprint: t.fingerprint, direction: t.direction}
	if !t.merchantID.Valid {
		d.accountID = uuid.NullUUID{UUID: t.accountID, Valid: true}
	}
	if m == MatchAmount {
		d.currency = sql.NullString{String: t.currency, Valid: true}
		d.min = sql.NullFloat64{Float64: round2(t.amount * (1 - amountSlack)), Valid: true}
		d.max = sql.NullFloat64{Float64: round2(t.amount * (1 + amountSlack)), Valid: true}
	}
	return d
}

func round2(v float64) float64 { return math.Round(v*100) / 100 }

// matchingFrom is the user's transactions match m takes, as t; its
// parameters are $1 the user and then its own. Entries kept by hand are
// matched by their name as it was before the edit, on their own account.
func (t target) matchingFrom(m Match) (string, []any) {
	if t.byName {
		return `FROM transactions t
			JOIN accounts a ON a.id = t.account_id AND a.user_id = $1
			 AND t.account_id = $2 AND t.credit_debit = $3 AND lower(btrim(t.clean_merchant_name)) = $4`,
			[]any{t.accountID, t.direction, t.name}
	}
	rel, args := t.draft(m).sql(2)
	return `FROM transactions t
		JOIN payment_series ps ON ps.id = t.series_id AND ps.user_id = $1
		JOIN ` + rel + ` ON ` + matchSQL("r", "t", "ps"), args
}

// Option is one way to widen a relabel, as the user picks it.
type Option struct {
	Match Match `json:"match"`
	// The other payments it takes, besides the edited one; Hand of them
	// were labelled by hand, and are left alone unless picked one by one.
	Count int `json:"count"`
	Hand  int `json:"hand"`
	// Their date span and amounts; Currency is empty when they differ.
	From     string  `json:"from"`
	To       string  `json:"to"`
	Low      float64 `json:"low"`
	High     float64 `json:"high"`
	Currency string  `json:"currency"`
}

type Similar struct {
	Payee   string   `json:"payee"`
	Options []Option `json:"options"`
	// The option to start on: the price when the payee charges a steady
	// one (a bill), else the whole payee. Empty when there are none.
	Default Match `json:"default"`
	// Matched by name, past entries only: no rule labels new ones.
	ByName bool `json:"by_name"`
}

// FindSimilar lists how a relabel of txID could widen. A price option that
// takes exactly what the whole payee does is left out: the payee then
// also follows a price change.
func FindSimilar(q Querier, userID, txID uuid.UUID) (Similar, error) {
	t, err := loadTarget(q, userID, txID)
	if err != nil {
		return Similar{}, err
	}
	s := Similar{Payee: t.payee, Options: []Option{}}
	if !t.hasPayee {
		return s, nil
	}
	s.ByName = t.byName
	matches := []Match{MatchAmount, MatchPayee}
	if t.byName {
		matches = matches[1:]
	}
	byMatch := map[Match]Option{}
	for _, m := range matches {
		o, err := option(q, userID, t, m)
		if err != nil {
			return Similar{}, err
		}
		byMatch[m] = o
	}
	amount, whole := byMatch[MatchAmount], byMatch[MatchPayee]
	if amount.Count > 0 && amount.Count < whole.Count {
		s.Options = append(s.Options, amount)
	}
	if whole.Count > 0 {
		s.Options = append(s.Options, whole)
	}
	switch {
	case len(s.Options) == 0:
	case s.Options[0].Match == MatchAmount && t.steady:
		s.Default = MatchAmount
	default:
		s.Default = MatchPayee
	}
	return s, nil
}

func option(q Querier, userID uuid.UUID, t target, m Match) (Option, error) {
	from, args := t.matchingFrom(m)
	o := Option{Match: m}
	var first, last sql.NullString
	var low, high sql.NullFloat64
	var currency sql.NullString
	err := q.QueryRow(
		fmt.Sprintf(`SELECT count(*), count(*) FILTER (WHERE `+t.handSQL()+`), to_char(min(t.booking_date), 'YYYY-MM-DD'), to_char(max(t.booking_date), 'YYYY-MM-DD'),
		        min(abs(t.amount)), max(abs(t.amount)), CASE WHEN count(DISTINCT t.currency) = 1 THEN min(t.currency) END
		 %s WHERE t.id <> $%d`, from, len(args)+2),
		append(append([]any{userID}, args...), t.id)...,
	).Scan(&o.Count, &o.Hand, &first, &last, &low, &high, &currency)
	o.From, o.To, o.Low, o.High, o.Currency = first.String, last.String, low.Float64, high.Float64, currency.String
	return o, err
}

// SimilarIDs is a page of the other payments match m takes, newest first,
// and how many there are.
func SimilarIDs(q Querier, userID, txID uuid.UUID, m Match, limit, offset int) ([]uuid.UUID, error) {
	t, err := loadTarget(q, userID, txID)
	if err != nil {
		return nil, err
	}
	if m == MatchOne {
		return []uuid.UUID{}, nil
	}
	if !t.hasPayee {
		return nil, ErrNoPayee
	}
	from, args := t.matchingFrom(m)
	n := len(args) + 2
	rows, err := q.Query(
		fmt.Sprintf(`SELECT t.id %s WHERE t.id <> $%d ORDER BY t.booking_date DESC NULLS LAST, t.id LIMIT $%d OFFSET $%d`, from, n, n+1, n+2),
		append(append([]any{userID}, args...), t.id, limit, offset)...,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := []uuid.UUID{}
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}
