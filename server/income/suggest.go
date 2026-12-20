package income

import (
	"math"
	"slices"
	"sort"
	"time"

	"github.com/devnyxie/relorum/flexible"
	"github.com/google/uuid"
)

const (
	suggestLookbackDays = 200
	maxSuggestions      = 3
	// payShare and matchDays mirror flexible.ClaimPay: what counts as pay
	// when suggesting is what will count as pay once confirmed.
	payShare  = 0.5
	matchDays = 5
)

// defaultName is what a confirmed suggestion is called until the user
// renames it. Payer is shown beside it instead of naming it: bank text
// ("NORTHWIND SP. Z O.O. UL.") makes a poor name.
const defaultName = "Salary"

// Suggestion is a likely income, pre-filled for the user to confirm.
type Suggestion struct {
	Source
	// Payer is who it comes from, as the bank or a known merchant names
	// them.
	Payer         string  `json:"payer"`
	TypicalAmount float64 `json:"typical_amount"`
	Currency      string  `json:"currency"`
	LastPaid      string  `json:"last_paid"`
	PaidCount     int     `json:"paid_count"`
}

// credit is one booked payment in, from a recurring payment.
type credit struct {
	series   uuid.UUID
	date     time.Time
	amount   float64
	currency string
	payer    string
}

// suggest finds pay in past credits. A series that came in on a schedule
// seeds a suggestion; every other series whose credits land on the same
// due dates, at pay size, joins it - a bank that renamed the payer split
// one salary across several. Biggest first.
func suggest(credits []credit) []Suggestion {
	bySeries := map[uuid.UUID][]credit{}
	for _, c := range credits {
		bySeries[c.series] = append(bySeries[c.series], c)
	}
	seeds := make([]uuid.UUID, 0, len(bySeries))
	for id, cs := range bySeries {
		if len(cs) >= 2 {
			seeds = append(seeds, id)
		}
	}
	sort.Slice(seeds, func(i, j int) bool {
		ti, tj := total(bySeries[seeds[i]]), total(bySeries[seeds[j]])
		if ti != tj {
			return ti > tj
		}
		return seeds[i].String() < seeds[j].String()
	})

	used := map[uuid.UUID]bool{}
	var out []Suggestion
	for _, seed := range seeds {
		if used[seed] || len(out) == maxSuggestions {
			continue
		}
		typical := medianAmount(bySeries[seed])
		pay := payOnly(bySeries[seed], typical)
		sch, ok := flexible.InferSchedule(dates(pay))
		if !ok {
			continue
		}
		members := []uuid.UUID{seed}
		for id, cs := range bySeries {
			if id == seed || used[id] {
				continue
			}
			if joined := onSchedule(payOnly(cs, typical), sch); len(joined) > 0 {
				members = append(members, id)
				pay = append(pay, joined...)
			}
		}
		if refined, ok := flexible.InferSchedule(dates(pay)); ok {
			sch = refined
		}
		for _, id := range members {
			used[id] = true
		}
		slices.SortFunc(members, func(a, b uuid.UUID) int { return compareUUID(a, b) })
		slices.SortFunc(pay, func(a, b credit) int { return a.date.Compare(b.date) })
		latest := pay[len(pay)-1]
		s := Suggestion{
			Source:        Source{Name: defaultName, SeriesIDs: members},
			Payer:         latest.payer,
			TypicalAmount: math.Round(medianAmount(pay[max(0, len(pay)-3):])*100) / 100,
			Currency:      latest.currency,
			LastPaid:      latest.date.Format(time.DateOnly),
			PaidCount:     len(pay),
		}
		s.fromSchedule(sch)
		out = append(out, s)
	}
	return out
}

func payOnly(cs []credit, typical float64) []credit {
	var out []credit
	for _, c := range cs {
		if c.amount >= payShare*typical {
			out = append(out, c)
		}
	}
	return out
}

// onSchedule are the credits within matchDays of one of sch's due dates.
func onSchedule(cs []credit, sch flexible.Schedule) []credit {
	if len(cs) == 0 {
		return nil
	}
	from, to := cs[0].date, cs[0].date
	for _, c := range cs {
		if c.date.Before(from) {
			from = c.date
		}
		if c.date.After(to) {
			to = c.date
		}
	}
	dues := sch.Dates(from.AddDate(0, 0, -matchDays), to.AddDate(0, 0, matchDays))
	var out []credit
	for _, c := range cs {
		for _, d := range dues {
			if math.Abs(c.date.Sub(d).Hours()/24) <= matchDays {
				out = append(out, c)
				break
			}
		}
	}
	return out
}

func total(cs []credit) float64 {
	t := 0.0
	for _, c := range cs {
		t += c.amount
	}
	return t
}

func medianAmount(cs []credit) float64 {
	v := make([]float64, len(cs))
	for i, c := range cs {
		v[i] = c.amount
	}
	slices.Sort(v)
	n := len(v)
	if n%2 == 1 {
		return v[n/2]
	}
	return (v[n/2-1] + v[n/2]) / 2
}

func dates(cs []credit) []time.Time {
	out := make([]time.Time, len(cs))
	for i, c := range cs {
		out[i] = c.date
	}
	return out
}

func compareUUID(a, b uuid.UUID) int {
	switch as, bs := a.String(), b.String(); {
	case as < bs:
		return -1
	case as > bs:
		return 1
	}
	return 0
}

// Suggestions are the likely incomes in the user's last months of credits,
// leaving out recurring payments already confirmed as income or dismissed.
func Suggestions(q Querier, userID uuid.UUID, today time.Time) ([]Suggestion, error) {
	rows, err := q.Query(
		`SELECT t.series_id, t.booking_date, t.amount, t.currency,
		        COALESCE(CASE WHEN t.title_source <> 'auto' THEN NULLIF(t.clean_merchant_name, '') END,
		                 NULLIF(m.clean_name, ''), NULLIF(btrim(t.counterparty_name), ''), 'Income')
		 FROM transactions t
		 JOIN payment_series ps ON ps.id = t.series_id AND ps.user_id = $1
		 LEFT JOIN merchants m ON m.id = ps.merchant_id
		 WHERE t.credit_debit = 'CRDT' AND t.booking_date >= $2::date AND t.booking_date IS NOT NULL
		   AND (t.status IS NULL OR t.status IN ('', 'BOOK'))
		   AND NOT EXISTS (SELECT 1 FROM income_source_series l WHERE l.series_id = t.series_id)
		   AND NOT EXISTS (SELECT 1 FROM income_suggestion_dismissals d WHERE d.user_id = $1 AND d.series_id = t.series_id)
		 ORDER BY t.booking_date`,
		userID, today.AddDate(0, 0, -suggestLookbackDays).Format(time.DateOnly),
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var credits []credit
	for rows.Next() {
		var c credit
		if err := rows.Scan(&c.series, &c.date, &c.amount, &c.currency, &c.payer); err != nil {
			return nil, err
		}
		credits = append(credits, c)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	out := suggest(credits)
	if out == nil {
		out = []Suggestion{}
	}
	return out, nil
}
