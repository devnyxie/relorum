package payments

import (
	"database/sql"
	"errors"
	"github.com/devnyxie/relorum/recurrence"
	"math"
	"sort"
	"time"

	"github.com/devnyxie/relorum/merchants"
	"github.com/devnyxie/relorum/payee"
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

const maxAmounts = 60

type Payee struct {
	Key  string `json:"key"`
	Name string `json:"name"`
	Kind string `json:"kind"` // "bills" | "shop" | "rare"
	// MerchantID is set when the payee is a known shop. SeriesID, one of
	// its series on one account, also stands for the payee: following it
	// whole takes everything the bank files under that name.
	MerchantID *uuid.UUID `json:"merchantId,omitempty"`
	SeriesID   *uuid.UUID `json:"seriesId,omitempty"`
	// The account the charges came from, so a binding is that person's;
	// nil on the "every account" row of a shop several accounts pay.
	Account  *PayeeAccount `json:"account"`
	Currency string        `json:"currency"`
	// Today's rate from Currency to the primary currency; nil when unrated.
	PrimaryRate   *float64 `json:"primaryRate"`
	ChargeCount   int      `json:"chargeCount"`
	MonthlySpend  float64  `json:"monthlySpend"`
	LastSeen      string   `json:"lastSeen"`
	SuggestedType string   `json:"suggestedType"`
	Bills         []Bill   `json:"bills"`
	Amounts       []Amount `json:"amounts"`
	// The latest charges, oldest first, for a chart of the payee.
	Charges []Charge `json:"charges"`
}

type PayeeAccount struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
	Bank string    `json:"bank"`
}

type Bill struct {
	SeriesID        uuid.UUID `json:"seriesId"`
	Name            string    `json:"name"`
	Amount          float64   `json:"amount"`
	AvgIntervalDays float64   `json:"avgIntervalDays"`
	ChargeCount     int       `json:"chargeCount"`
	LastSeen        string    `json:"lastSeen"`
	SuggestedType   string    `json:"suggestedType"`
	// The item that already follows this bill; nil when it's free.
	Item *ItemOwner `json:"item"`
	// The item holding every one of its charges, put there by hand, when
	// nothing follows it yet.
	ChargesOn *ItemOwner `json:"chargesOn"`
	Charges   []Charge   `json:"charges"`
}

// Amount is charges that came to the same cent and have the same owner,
// newest first. A repeat is usually the same thing bought again. Item is
// the item that already holds them; nil when they're free.
type Amount struct {
	Amount  float64    `json:"amount"`
	Item    *ItemOwner `json:"item"`
	Charges []Receipt  `json:"charges"`
}

type ItemOwner struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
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
	owner     *ItemOwner // the item holding this charge, if any
	billTaken bool       // its series is a bill an item already follows
	follower  *ItemOwner // that item
	// The series' user decision, and this charge's own category - what
	// Suggestions reads.
	seriesStatus string
	txCategory   string
	txGeneric    bool
}

type payeeGroup struct {
	key          string
	name         string
	merchantID   uuid.NullUUID
	account      *PayeeAccount // nil: every account
	currency     string
	shopFollowed bool
	// householdFollowed: a rule follows the shop on every account.
	householdFollowed bool
	charges           []payeeCharge // newest first
}

// BankPayees lists the payees a user can add an item from, likeliest first:
// payees with bills, then shops by spend, then rare buys.
func BankPayees(db *sql.DB, userID uuid.UUID, today time.Time) ([]Payee, error) {
	groups, order, err := payeeGroups(db, userID, uuid.NullUUID{})
	if err != nil {
		return nil, err
	}
	since := spend.WindowStart(today)
	var payees []Payee
	for _, key := range order {
		if p, ok := buildPayee(groups[key], since); ok {
			payees = append(payees, p)
		}
	}
	for _, g := range sharedShops(groups, order) {
		// Only the whole shop: its bills and receipts are each account's.
		if p, ok := buildPayee(g, since); ok && p.MerchantID != nil {
			p.Kind, p.Bills, p.Amounts = "shop", []Bill{}, []Amount{}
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
	return payees, withPrimaryRates(db, userID, today, payees)
}

// wholePayeeSQL is a rule r taking everything from series ps's payee.
var wholePayeeSQL = payee.Of("r", "ps") + ` AND r.amount_min IS NULL AND NOT r.check_each`

// payeeGroups loads the user's debit charges grouped by account and payee,
// newest first; with onlySeries set, just the group that series belongs to.
// Each group is in its account's own currency.
func payeeGroups(db *sql.DB, userID uuid.UUID, onlySeries uuid.NullUUID) (map[string]*payeeGroup, []string, error) {
	rows, err := db.Query(
		`SELECT t.id, t.booking_date, abs(t.amount), ps.id, ps.fingerprint, ps.merchant_id, m.clean_name,
		        ps.resolved_name, COALESCE(ps.resolved_category, ''),
		        owner.id, owner.name,
		        follower.id, follower.name,
		        EXISTS(SELECT 1 FROM item_rules r WHERE r.user_id = $1 AND `+wholePayeeSQL+` AND r.account_id = t.account_id),
		        EXISTS(SELECT 1 FROM item_rules r WHERE r.user_id = $1 AND `+wholePayeeSQL+` AND r.account_id IS NULL),
		        ps.status, COALESCE(t.category, ''), t.category_generic,
		        ba.id, COALESCE(NULLIF(ba.name, ''), ba.iban, ''), COALESCE(bc.custom_name, bc.aspsp_name, ''), t.currency
		 FROM transactions t
		 JOIN accounts ba ON ba.id = t.account_id
		 LEFT JOIN bank_connections bc ON bc.id = ba.connection_id
		 JOIN payment_series_resolved ps ON ps.id = t.series_id
		 LEFT JOIN merchants m ON m.id = ps.merchant_id
		 LEFT JOIN LATERAL (
		   SELECT ti.id, ti.name FROM item_events e JOIN tracked_items ti ON ti.id = e.item_id
		   WHERE e.transaction_id = t.id LIMIT 1
		 ) owner ON true
		 LEFT JOIN LATERAL (
		   SELECT ti.id, ti.name FROM item_rules r JOIN tracked_items ti ON ti.id = r.item_id
		   WHERE r.user_id = $1 AND `+payee.Of("r", "ps")+`
		     AND (r.account_id IS NULL OR r.account_id = t.account_id)
		     AND (r.check_each OR ps.amount_mean BETWEEN r.amount_min AND r.amount_max)
		   LIMIT 1
		 ) follower ON true
		 WHERE ba.user_id = $1 AND t.credit_debit = 'DBIT' AND t.booking_date IS NOT NULL
		   AND COALESCE(ps.resolved_category, '') <> 'Income'
		   AND ($2::uuid IS NULL OR EXISTS (
		         SELECT 1 FROM payment_series target WHERE target.id = $2 AND target.user_id = $1
		           AND target.account_id = t.account_id
		           AND (target.merchant_id = ps.merchant_id
		                OR (target.merchant_id IS NULL AND ps.merchant_id IS NULL AND target.fingerprint = ps.fingerprint))))
		 ORDER BY t.booking_date DESC, t.id`,
		userID, onlySeries,
	)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()

	groups := map[string]*payeeGroup{}
	var order []string
	for rows.Next() {
		var c payeeCharge
		var fingerprint, currency string
		var merchantID uuid.NullUUID
		var merchantName sql.NullString
		var shopFollowed, householdFollowed bool
		var ownerID, followerID uuid.NullUUID
		var ownerName, followerName sql.NullString
		var acc PayeeAccount
		if err := rows.Scan(&c.txID, &c.date, &c.amount, &c.seriesID, &fingerprint, &merchantID, &merchantName,
			&c.seriesNm, &c.category, &ownerID, &ownerName, &followerID, &followerName, &shopFollowed, &householdFollowed,
			&c.seriesStatus, &c.txCategory, &c.txGeneric,
			&acc.ID, &acc.Name, &acc.Bank, &currency); err != nil {
			return nil, nil, err
		}
		if ownerID.Valid {
			c.owner = &ItemOwner{ID: ownerID.UUID, Name: ownerName.String}
		}
		if followerID.Valid {
			c.billTaken = true
			c.follower = &ItemOwner{ID: followerID.UUID, Name: followerName.String}
		}
		payee := "fp:" + fingerprint
		if merchantID.Valid {
			payee = "merchant:" + merchantID.UUID.String()
		}
		key := acc.ID.String() + "|" + payee + "|" + currency
		g, ok := groups[key]
		if !ok {
			name := c.seriesNm
			if merchantName.Valid {
				name = merchantName.String
			}
			g = &payeeGroup{key: key, name: name, merchantID: merchantID, account: &acc, currency: currency, shopFollowed: shopFollowed, householdFollowed: householdFollowed}
			groups[key] = g
			order = append(order, key)
		}
		g.charges = append(g.charges, c)
	}
	return groups, order, rows.Err()
}

// sharedShops are the "every account" rows: one per shop that two or more
// accounts pay in the same currency, for following it as a household.
func sharedShops(groups map[string]*payeeGroup, order []string) []*payeeGroup {
	byShop := map[string][]*payeeGroup{}
	var shops []string
	for _, key := range order {
		g := groups[key]
		if !g.merchantID.Valid {
			continue
		}
		shop := g.merchantID.UUID.String() + "|" + g.currency
		if _, ok := byShop[shop]; !ok {
			shops = append(shops, shop)
		}
		byShop[shop] = append(byShop[shop], g)
	}
	var out []*payeeGroup
	for _, shop := range shops {
		parts := byShop[shop]
		if len(parts) < 2 {
			continue
		}
		g := &payeeGroup{key: "shop:" + shop, name: parts[0].name, merchantID: parts[0].merchantID, currency: parts[0].currency, shopFollowed: parts[0].householdFollowed}
		for _, part := range parts {
			g.charges = append(g.charges, part.charges...)
		}
		sort.Slice(g.charges, func(i, j int) bool { return g.charges[i].date.After(g.charges[j].date) })
		out = append(out, g)
	}
	return out
}

// Suggestions are the series worth asking about, derived live from the
// same charges and rule the add flow uses: no decision on them yet, a bill
// by recurrence.Classify, nothing already following their payee, and a
// latest charge whose category still leaves something to ask.
func Suggestions(db *sql.DB, userID uuid.UUID) ([]uuid.UUID, error) {
	groups, order, err := payeeGroups(db, userID, uuid.NullUUID{})
	if err != nil {
		return nil, err
	}
	var out []uuid.UUID
	for _, key := range order {
		g := groups[key]
		if g.shopFollowed {
			continue
		}
		bySeries := map[uuid.UUID][]payeeCharge{}
		var seriesOrder []uuid.UUID
		for _, c := range g.charges {
			if _, ok := bySeries[c.seriesID]; !ok {
				seriesOrder = append(seriesOrder, c.seriesID)
			}
			bySeries[c.seriesID] = append(bySeries[c.seriesID], c)
		}
		for _, id := range seriesOrder {
			members := bySeries[id]
			latest := members[0]
			category := latest.txCategory
			if category == "" {
				category = merchants.Uncategorized
			}
			if latest.seriesStatus != "open" || latest.billTaken || !merchants.RecurringEligible(category, latest.txGeneric) {
				continue
			}
			if _, ok := recurrence.Classify(points(members)); ok {
				out = append(out, id)
			}
		}
	}
	return out, nil
}

var (
	ErrSeriesNotFound = errors.New("payment not found")
	ErrBillTracked    = errors.New("an item already follows this bill")
	ErrShopFollowed   = errors.New("an item already follows everything from this payee")
	ErrNotABill       = errors.New("these charges don't repeat like a bill")
)

type BillPick struct {
	Payee Payee `json:"payee"`
	Bill  Bill  `json:"bill"`
}

// BankBillPick is one series as a bill to start an item from, with its
// payee - what the recurring-payment feed's "Track as item" opens on. The
// bill comes straight from the series, so a shop's two-charge bill the
// payee list leaves out (see buildPayee) still opens.
func BankBillPick(db *sql.DB, userID, seriesID uuid.UUID, today time.Time) (BillPick, error) {
	groups, order, err := payeeGroups(db, userID, uuid.NullUUID{UUID: seriesID, Valid: true})
	if err != nil {
		return BillPick{}, err
	}
	if len(order) == 0 {
		return BillPick{}, ErrSeriesNotFound
	}
	g := groups[order[0]]
	var members []payeeCharge
	for _, c := range g.charges {
		if c.seriesID == seriesID {
			members = append(members, c)
		}
	}
	switch {
	case len(members) == 0:
		return BillPick{}, ErrSeriesNotFound
	case members[0].billTaken:
		return BillPick{}, ErrBillTracked
	case g.shopFollowed:
		return BillPick{}, ErrShopFollowed
	}
	gap, ok := recurrence.Classify(points(members))
	if !ok {
		return BillPick{}, ErrNotABill
	}
	payee, ok := buildPayee(g, spend.WindowStart(today))
	if !ok {
		return BillPick{}, ErrNotABill
	}
	payees := []Payee{payee}
	if err := withPrimaryRates(db, userID, today, payees); err != nil {
		return BillPick{}, err
	}
	return BillPick{Payee: payees[0], Bill: newBill(seriesID, members, gap)}, nil
}

// withPrimaryRates sets each payee's rate to the primary currency, today.
func withPrimaryRates(db *sql.DB, userID uuid.UUID, today time.Time, payees []Payee) error {
	rates := map[string]*float64{}
	for i := range payees {
		currency := payees[i].Currency
		rate, ok := rates[currency]
		if !ok {
			var r sql.NullFloat64
			if err := db.QueryRow(`SELECT fx_rate($1, primary_currency, $3::date) FROM users WHERE id=$2`, currency, userID, today).Scan(&r); err != nil {
				return err
			}
			if r.Valid {
				rate = &r.Float64
			}
			rates[currency] = rate
		}
		payees[i].PrimaryRate = rate
	}
	return nil
}

func buildPayee(g *payeeGroup, since time.Time) (Payee, bool) {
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
		Account:      g.account,
		Currency:     g.currency,
		ChargeCount:  len(g.charges),
		MonthlySpend: spend.Monthly(recent),
		LastSeen:     g.charges[0].date.Format("2006-01-02"),
		Bills:        []Bill{},
		Charges:      chartCharges(g.charges),
	}
	if g.account != nil {
		p.SeriesID = &g.charges[0].seriesID
	}

	var other []payeeCharge
	steady := map[uuid.UUID]float64{}
	for _, id := range seriesOrder {
		if gap, ok := recurrence.Classify(points(bySeries[id])); ok {
			steady[id] = gap
		} else {
			other = append(other, bySeries[id]...)
		}
	}
	// On top of the shared rule: among a shop's varying charges, the same
	// order twice is a repeat, not a bill, so a bill there needs a third
	// charge.
	if len(other) > 0 {
		for id := range steady {
			if len(bySeries[id]) < 3 {
				other = append(other, bySeries[id]...)
				delete(steady, id)
			}
		}
	}
	// Bills items already follow stay listed under their item, after the
	// free ones.
	freeBills := 0
	var held []Bill
	for _, id := range seriesOrder {
		gap, ok := steady[id]
		if !ok {
			continue
		}
		b := newBill(id, bySeries[id], gap)
		if b.Item != nil {
			held = append(held, b)
			continue
		}
		p.Bills = append(p.Bills, b)
		freeBills++
	}
	p.Bills = append(p.Bills, held...)
	sort.Slice(other, func(i, j int) bool { return other[i].date.After(other[j].date) })

	switch {
	case len(other) == 0:
		p.Kind = "bills"
	case len(other) <= 2 && len(p.Bills) == 0:
		p.Kind = "rare"
	default:
		p.Kind = "shop"
	}

	// Charges items already hold stay listed under their item: they can be
	// moved by hand, and hiding them made a payee look empty.
	p.Amounts = sameAmounts(other)

	if p.Kind == "shop" && g.merchantID.Valid {
		id := g.merchantID.UUID
		p.MerchantID = &id
	}
	// Nothing left to add: its bills are followed and its charges taken.
	if freeBills == 0 && !anyFree(other) && p.MerchantID == nil {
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

func newBill(id uuid.UUID, newestFirst []payeeCharge, gap float64) Bill {
	latest := newestFirst[0]
	return Bill{
		SeriesID:        id,
		Name:            latest.seriesNm,
		Amount:          latest.amount,
		AvgIntervalDays: gap,
		ChargeCount:     len(newestFirst),
		LastSeen:        latest.date.Format("2006-01-02"),
		SuggestedType:   SuggestItemType(latest.category, &gap, false),
		Item:            latest.follower,
		ChargesOn:       commonOwner(newestFirst),
		Charges:         chartCharges(newestFirst),
	}
}

// commonOwner is the item holding every one of the charges, if one does.
func commonOwner(charges []payeeCharge) *ItemOwner {
	owner := charges[0].owner
	for _, c := range charges {
		if c.owner == nil || owner == nil || c.owner.ID != owner.ID {
			return nil
		}
	}
	return owner
}

func points(charges []payeeCharge) []recurrence.Charge {
	out := make([]recurrence.Charge, len(charges))
	for i, c := range charges {
		out[i] = recurrence.Charge{Date: c.date, Amount: c.amount}
	}
	return out
}

func cents(amount float64) int64 { return int64(math.Round(amount * 100)) }

func anyFree(charges []payeeCharge) bool {
	for _, c := range charges {
		if c.owner == nil {
			return true
		}
	}
	return false
}

// sameAmounts groups charges that match to the cent and share an owner:
// free charges first, then those items hold; within each, repeats first,
// the most repeated first, then single charges, newest first.
func sameAmounts(newestFirst []payeeCharge) []Amount {
	type group struct {
		cents int64
		owner uuid.UUID
	}
	index := map[group]int{}
	out := []Amount{}
	for _, c := range newestFirst {
		key := group{cents: cents(c.amount)}
		if c.owner != nil {
			key.owner = c.owner.ID
		}
		i, ok := index[key]
		if !ok {
			i = len(out)
			index[key] = i
			out = append(out, Amount{Amount: float64(key.cents) / 100, Item: c.owner})
		}
		out[i].Charges = append(out[i].Charges, Receipt{TransactionID: c.txID, Date: c.date.Format("2006-01-02"), Amount: c.amount})
	}
	sort.SliceStable(out, func(i, j int) bool {
		if (out[i].Item == nil) != (out[j].Item == nil) {
			return out[i].Item == nil
		}
		return len(out[i].Charges) > len(out[j].Charges)
	})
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
