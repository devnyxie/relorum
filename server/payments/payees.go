package payments

import (
	"database/sql"
	"math"
	"sort"
	"time"

	"github.com/devnyxie/relorum/spend"
	"github.com/google/uuid"
)

// A payee is who the bank says money went to: one merchant, or one payment
// fingerprint when no merchant is known. What people add from a payee
// depends on how it charges:
//   - bills: the same thing on a steady rhythm (rent, Netflix);
//   - shop: different amounts every time (Biedronka);
//   - rare: one or two purchases (an optician).
// Amount bands (payment series) stay internal: a bill is a band with a
// steady rhythm, everything else is shown as its charges, grouped only when
// they match to the cent.

const (
	minBillCharges   = 2
	minBillGapDays   = 7
	maxBillGapSpread = 0.2  // coefficient of variation of the gaps
	samePrice        = 0.02 // charges this close count as the same price
	maxPriceChanges  = 1    // a bill may go up (or down) once
	maxAmounts       = 60
)

type Payee struct {
	Key  string `json:"key"`
	Name string `json:"name"`
	Kind string `json:"kind"` // "bills" | "shop" | "rare"
	// MerchantID is set when everything from the payee can be followed.
	MerchantID    *uuid.UUID `json:"merchantId,omitempty"`
	Currency      string     `json:"currency"`
	ChargeCount   int        `json:"chargeCount"`
	MonthlySpend  float64    `json:"monthlySpend"`
	LastSeen      string     `json:"lastSeen"`
	SuggestedType string     `json:"suggestedType"`
	Bills         []Bill     `json:"bills"`
	Amounts       []Amount   `json:"amounts"`
	// The latest charges, oldest first, for a chart of the payee.
	Charges []Charge `json:"charges"`
}

type Bill struct {
	SeriesID        uuid.UUID `json:"seriesId"`
	Name            string    `json:"name"`
	Amount          float64   `json:"amount"`
	AvgIntervalDays float64   `json:"avgIntervalDays"`
	ChargeCount     int       `json:"chargeCount"`
	LastSeen        string    `json:"lastSeen"`
	SuggestedType   string    `json:"suggestedType"`
	Charges         []Charge  `json:"charges"`
}

// Amount is the charges no item owns yet that came to the same cent,
// newest first. A repeat is usually the same thing bought again.
type Amount struct {
	Amount  float64   `json:"amount"`
	Charges []Receipt `json:"charges"`
}

type Receipt struct {
	TransactionID uuid.UUID `json:"transactionId"`
	Date          string    `json:"date"`
	Amount        float64   `json:"amount"`
}

type payeeCharge struct {
	txID      uuid.UUID
	date      time.Time
	amount    float64
	seriesID  uuid.UUID
	seriesNm  string
	category  string
	assigned  bool
	billTaken bool // its series is a bill an item already follows
}

type payeeGroup struct {
	key          string
	name         string
	merchantID   uuid.NullUUID
	shopFollowed bool
	charges      []payeeCharge // newest first
}

// BankPayees lists the payees a user can add an item from, likeliest first:
// payees with bills, then shops by spend, then rare buys.
func BankPayees(db *sql.DB, userID uuid.UUID, today time.Time) ([]Payee, error) {
	var currency string
	if err := db.QueryRow(`SELECT currency FROM users WHERE id=$1`, userID).Scan(&currency); err != nil {
		return nil, err
	}
	rows, err := db.Query(
		`SELECT t.id, t.booking_date, abs(t.amount), ps.id, ps.fingerprint, ps.merchant_id, m.clean_name,
		        ps.resolved_name, COALESCE(ps.resolved_category, ''),
		        EXISTS(SELECT 1 FROM item_events e WHERE e.transaction_id = t.id),
		        EXISTS(SELECT 1 FROM item_rules r WHERE r.series_id = ps.id),
		        EXISTS(SELECT 1 FROM item_rules r WHERE r.user_id = $1 AND r.merchant_id = ps.merchant_id)
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 JOIN payment_series_resolved ps ON ps.id = t.series_id
		 LEFT JOIN merchants m ON m.id = ps.merchant_id
		 WHERE bc.user_id = $1 AND t.credit_debit = 'DBIT' AND t.booking_date IS NOT NULL
		   AND (ba.currency IS NULL OR ba.currency = $2)
		   AND COALESCE(ps.resolved_category, '') <> 'Income'
		 ORDER BY t.booking_date DESC, t.id`,
		userID, currency,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	groups := map[string]*payeeGroup{}
	var order []string
	for rows.Next() {
		var c payeeCharge
		var fingerprint string
		var merchantID uuid.NullUUID
		var merchantName sql.NullString
		var shopFollowed bool
		if err := rows.Scan(&c.txID, &c.date, &c.amount, &c.seriesID, &fingerprint, &merchantID, &merchantName,
			&c.seriesNm, &c.category, &c.assigned, &c.billTaken, &shopFollowed); err != nil {
			return nil, err
		}
		key := "fp:" + fingerprint
		if merchantID.Valid {
			key = "merchant:" + merchantID.UUID.String()
		}
		g, ok := groups[key]
		if !ok {
			name := c.seriesNm
			if merchantName.Valid {
				name = merchantName.String
			}
			g = &payeeGroup{key: key, name: name, merchantID: merchantID, shopFollowed: shopFollowed}
			groups[key] = g
			order = append(order, key)
		}
		g.charges = append(g.charges, c)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	since := spend.WindowStart(today)
	var payees []Payee
	for _, key := range order {
		if p, ok := buildPayee(groups[key], currency, since); ok {
			payees = append(payees, p)
		}
	}
	rank := map[string]int{"bills": 0, "shop": 1, "rare": 2}
	sort.SliceStable(payees, func(i, j int) bool {
		if rank[payees[i].Kind] != rank[payees[j].Kind] {
			return rank[payees[i].Kind] < rank[payees[j].Kind]
		}
		if payees[i].Kind == "shop" {
			return payees[i].MonthlySpend > payees[j].MonthlySpend
		}
		return payees[i].LastSeen > payees[j].LastSeen
	})
	return payees, nil
}

func buildPayee(g *payeeGroup, currency string, since time.Time) (Payee, bool) {
	if g.shopFollowed {
		return Payee{}, false
	}
	bySeries := map[uuid.UUID][]payeeCharge{}
	var seriesOrder []uuid.UUID
	var recent float64
	for _, c := range g.charges {
		if _, ok := bySeries[c.seriesID]; !ok {
			seriesOrder = append(seriesOrder, c.seriesID)
		}
		bySeries[c.seriesID] = append(bySeries[c.seriesID], c)
		if !c.date.Before(since) {
			recent += c.amount
		}
	}

	p := Payee{
		Key:          g.key,
		Name:         g.name,
		Currency:     currency,
		ChargeCount:  len(g.charges),
		MonthlySpend: spend.Monthly(recent),
		LastSeen:     g.charges[0].date.Format("2006-01-02"),
		Bills:        []Bill{},
		Charges:      chartCharges(g.charges),
	}

	var other []payeeCharge
	steady := map[uuid.UUID]float64{}
	for _, id := range seriesOrder {
		if gap, ok := steadyRhythm(bySeries[id]); ok {
			steady[id] = gap
		} else {
			other = append(other, bySeries[id]...)
		}
	}
	// Among a shop's varying charges, the same order twice is a repeat, not
	// a bill: a bill there needs a third charge.
	if len(other) > 0 {
		for id := range steady {
			if len(bySeries[id]) < 3 {
				other = append(other, bySeries[id]...)
				delete(steady, id)
			}
		}
	}
	for _, id := range seriesOrder {
		gap, ok := steady[id]
		members := bySeries[id]
		if !ok || members[0].billTaken {
			continue
		}
		p.Bills = append(p.Bills, Bill{
			SeriesID:        id,
			Name:            members[0].seriesNm,
			Amount:          members[0].amount,
			AvgIntervalDays: gap,
			ChargeCount:     len(members),
			LastSeen:        members[0].date.Format("2006-01-02"),
			SuggestedType:   SuggestItemType(members[0].category, &gap, false),
			Charges:         chartCharges(members),
		})
	}
	sort.Slice(other, func(i, j int) bool { return other[i].date.After(other[j].date) })

	switch {
	case len(other) == 0:
		p.Kind = "bills"
	case len(other) <= 2 && len(p.Bills) == 0:
		p.Kind = "rare"
	default:
		p.Kind = "shop"
	}

	var open []payeeCharge
	for _, c := range other {
		if !c.assigned {
			open = append(open, c)
		}
	}
	p.Amounts = sameAmounts(open)

	if p.Kind == "shop" && g.merchantID.Valid {
		id := g.merchantID.UUID
		p.MerchantID = &id
	}
	// Nothing left to add: its bills are followed and its charges taken.
	if len(p.Bills) == 0 && len(p.Amounts) == 0 && p.MerchantID == nil {
		return Payee{}, false
	}

	var gap *float64
	if len(other) >= 2 {
		v := other[0].date.Sub(other[len(other)-1].date).Hours() / 24 / float64(len(other)-1)
		gap = &v
	}
	switch {
	case p.Kind == "rare":
		p.SuggestedType = "durable"
	case len(other) > 0:
		p.SuggestedType = SuggestItemType(other[0].category, gap, true)
	default:
		p.SuggestedType = p.Bills[0].SuggestedType
	}
	return p, true
}

// steadyRhythm reports a band's average gap and whether it charges like a
// bill: the same price (it may change once), at least a week apart, on a
// steady beat. Shopping trips that happen to land two weeks apart fail on
// price; two identical charges a month apart already pass.
func steadyRhythm(members []payeeCharge) (float64, bool) {
	if len(members) < minBillCharges {
		return 0, false
	}
	changes := 0
	for i := 0; i < len(members)-1; i++ {
		if math.Abs(members[i].amount-members[i+1].amount) > samePrice*members[i+1].amount {
			changes++
		}
	}
	// Two charges are only a bill when they're the same to the cent.
	if changes > maxPriceChanges || (len(members) == 2 && cents(members[0].amount) != cents(members[1].amount)) {
		return 0, false
	}
	gaps := make([]float64, 0, len(members)-1)
	var sum float64
	for i := 0; i < len(members)-1; i++ {
		g := members[i].date.Sub(members[i+1].date).Hours() / 24
		gaps = append(gaps, g)
		sum += g
	}
	mean := sum / float64(len(gaps))
	if mean < minBillGapDays {
		return mean, false
	}
	var variance float64
	for _, g := range gaps {
		variance += (g - mean) * (g - mean)
	}
	spread := math.Sqrt(variance/float64(len(gaps))) / mean
	return mean, spread <= maxBillGapSpread
}

func cents(amount float64) int64 { return int64(math.Round(amount * 100)) }

// sameAmounts groups charges that match to the cent: repeats first, the
// most repeated first, then single charges, newest first.
func sameAmounts(newestFirst []payeeCharge) []Amount {
	index := map[int64]int{}
	out := []Amount{}
	for _, c := range newestFirst {
		i, ok := index[cents(c.amount)]
		if !ok {
			i = len(out)
			index[cents(c.amount)] = i
			out = append(out, Amount{Amount: float64(cents(c.amount)) / 100})
		}
		out[i].Charges = append(out[i].Charges, Receipt{TransactionID: c.txID, Date: c.date.Format("2006-01-02"), Amount: c.amount})
	}
	sort.SliceStable(out, func(i, j int) bool { return len(out[i].Charges) > len(out[j].Charges) })
	if len(out) > maxAmounts {
		out = out[:maxAmounts]
	}
	return out
}

// chartCharges is the latest chargesPerSeries charges, oldest first.
func chartCharges(newestFirst []payeeCharge) []Charge {
	n := len(newestFirst)
	if n > chargesPerSeries {
		n = chargesPerSeries
	}
	out := make([]Charge, n)
	for i := 0; i < n; i++ {
		c := newestFirst[n-1-i]
		out[i] = Charge{Date: c.date.Format("2006-01-02"), Amount: c.amount}
	}
	return out
}
