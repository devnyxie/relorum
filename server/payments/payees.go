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
	// Every price it charges that an item can still follow, latest first: what a
	// subscription starts from, before it has a rhythm to be a bill by.
	Payments []Payment `json:"payments"`
	// What items already follow of it, on the same accounts: nothing else can
	// follow all of it, or amounts that overlap.
	Followed []FollowedPart `json:"followed"`
	// The latest charges, oldest first, for a chart of the payee.
	Charges []Charge `json:"charges"`
}

type PayeeAccount struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
	Bank string    `json:"bank"`
}

// FollowedPart is one item's hold on a payee: its amounts, or nil for any.
type FollowedPart struct {
	Item      ItemOwner `json:"item"`
	AmountMin *float64  `json:"amountMin"`
	AmountMax *float64  `json:"amountMax"`
}

func (f FollowedPart) amounts() *payee.Range {
	if f.AmountMin == nil {
		return nil
	}
	return &payee.Range{Min: *f.AmountMin, Max: *f.AmountMax}
}

// Payment is one series: a payee at about one price. Name and Amount are its
// latest charge's, titled as in Expenses.
type Payment struct {
	SeriesID uuid.UUID `json:"seriesId"`
	Name     string    `json:"name"`
	Amount   float64   `json:"amount"`
	// nil until its charges show one.
	AvgIntervalDays *float64 `json:"avgIntervalDays"`
	ChargeCount     int      `json:"chargeCount"`
	LastSeen        string   `json:"lastSeen"`
	SuggestedType   string   `json:"suggestedType"`
	// ChecksEach when its price varies too much to follow by amount: an item
	// following it asks about each new charge.
	ChecksEach bool     `json:"checksEach"`
	Charges    []Charge `json:"charges"`
}

// Bill is a payment on a steady rhythm.
type Bill struct {
	Payment
	// The item that already follows this bill; nil when it's free.
	Item *ItemOwner `json:"item"`
	// The item whose amounts from this payee overlap this bill's, so nothing
	// else can follow it; nil when Item is set or nothing is in the way.
	BlockedBy *ItemOwner `json:"blockedBy"`
	// The item holding every one of its charges, put there by hand, when
	// nothing follows it yet.
	ChargesOn *ItemOwner `json:"chargesOn"`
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
	// What items follow of it on this account, and on every account.
	followed, householdParts []FollowedPart
	charges                  []payeeCharge // newest first
}

// BankPayees lists the payees a user can add an item from, the latest paid
// first: people add what they just paid for.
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
			p.Kind, p.Bills, p.Amounts, p.Payments = "shop", []Bill{}, []Amount{}, []Payment{}
			payees = append(payees, p)
		}
	}
	sort.SliceStable(payees, func(i, j int) bool { return payees[i].LastSeen > payees[j].LastSeen })
	return payees, withPrimaryRates(db, userID, today, payees)
}

// wholePayeeSQL is a rule r taking everything from series ps's payee.
var wholePayeeSQL = payee.Of("r", "ps") + ` AND r.amount_min IS NULL AND NOT r.check_each`

// payeeGroups loads the user's debit charges grouped by account and payee,
// newest first; with onlySeries set, just the group that series belongs to.
// Each group is in its account's own currency.
func payeeGroups(db *sql.DB, userID uuid.UUID, onlySeries uuid.NullUUID) (map[string]*payeeGroup, []string, error) {
	followed, err := followedParts(db, userID)
	if err != nil {
		return nil, nil, err
	}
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
		payeeKey := payeeKeyOf(merchantID, fingerprint)
		key := acc.ID.String() + "|" + payeeKey + "|" + currency
		g, ok := groups[key]
		if !ok {
			name := c.seriesNm
			if merchantName.Valid {
				name = merchantName.String
			}
			g = &payeeGroup{key: key, name: name, merchantID: merchantID, account: &acc, currency: currency, shopFollowed: shopFollowed, householdFollowed: householdFollowed,
				followed: followed[followScope{payeeKey, uuid.NullUUID{UUID: acc.ID, Valid: true}}], householdParts: followed[followScope{payee: payeeKey}]}
			groups[key] = g
			order = append(order, key)
		}
		g.charges = append(g.charges, c)
	}
	return groups, order, rows.Err()
}

func payeeKeyOf(merchantID uuid.NullUUID, fingerprint string) string {
	if merchantID.Valid {
		return "merchant:" + merchantID.UUID.String()
	}
	return "fp:" + fingerprint
}

// followScope is one payee on one account; a null account is every account.
type followScope struct {
	payee   string
	account uuid.NullUUID
}

// followedParts are what the user's items follow of each payee.
func followedParts(db *sql.DB, userID uuid.UUID) (map[followScope][]FollowedPart, error) {
	rows, err := db.Query(
		`SELECT r.merchant_id, COALESCE(r.payee_fingerprint, ''), r.account_id, r.amount_min, r.amount_max, ti.id, ti.name
		 FROM item_rules r JOIN tracked_items ti ON ti.id = r.item_id
		 WHERE r.user_id = $1 ORDER BY r.created_at`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[followScope][]FollowedPart{}
	for rows.Next() {
		var merchantID, accountID uuid.NullUUID
		var fingerprint string
		var part FollowedPart
		if err := rows.Scan(&merchantID, &fingerprint, &accountID, &part.AmountMin, &part.AmountMax, &part.Item.ID, &part.Item.Name); err != nil {
			return nil, err
		}
		scope := followScope{payeeKeyOf(merchantID, fingerprint), accountID}
		out[scope] = append(out[scope], part)
	}
	return out, rows.Err()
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
		g := &payeeGroup{key: "shop:" + shop, name: parts[0].name, merchantID: parts[0].merchantID, currency: parts[0].currency, shopFollowed: parts[0].householdFollowed, followed: parts[0].householdParts}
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
			if latest.seriesStatus != "open" || latest.billTaken || g.blocker(members) != nil || !merchants.RecurringEligible(category, latest.txGeneric) {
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
	case members[0].billTaken, g.blocker(members) != nil:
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
		Payments:     []Payment{},
		Followed:     append([]FollowedPart{}, g.followed...),
		Charges:      chartCharges(g.charges),
	}
	if g.account != nil {
		p.SeriesID = &g.charges[0].seriesID
	}

	var other []payeeCharge
	steady := map[uuid.UUID]float64{}
	for _, id := range seriesOrder {
		members := bySeries[id]
		gap, isBill := recurrence.Classify(points(members))
		if isBill {
			steady[id] = gap
		} else {
			other = append(other, members...)
		}
		if latest := members[0]; !latest.billTaken && latest.owner == nil && g.blocker(members) == nil {
			rhythm := &gap
			if !isBill {
				rhythm = usualGap(members)
			}
			p.Payments = append(p.Payments, newPayment(id, members, rhythm))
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
	// Bills items already follow, or stand in the way of, stay listed under
	// that item, after the free ones.
	freeBills, blocked := 0, false
	var held []Bill
	for _, id := range seriesOrder {
		gap, ok := steady[id]
		if !ok {
			continue
		}
		b := newBill(id, bySeries[id], gap)
		if b.Item == nil {
			b.BlockedBy = g.blocker(bySeries[id])
		}
		blocked = blocked || b.BlockedBy != nil
		if b.Item != nil || b.BlockedBy != nil {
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
	// Nothing left to add: its bills are followed and its charges taken. A
	// blocked bill is on no item, so it stays, to say why.
	if freeBills == 0 && !blocked && !anyFree(other) && p.MerchantID == nil {
		return Payee{}, false
	}

	var gap *float64
	if len(other) >= 2 {
		v := other[0].date.Sub(other[len(other)-1].date).Hours() / 24 / float64(len(other)-1)
		gap = &v
	}
	switch {
	case p.Kind == "rare":
		p.SuggestedType = suggestRareType(other[0].category)
	case len(other) > 0:
		p.SuggestedType = SuggestItemType(other[0].category, gap, true)
	default:
		p.SuggestedType = p.Bills[0].SuggestedType
	}
	return p, true
}

// usualAmounts is the range an item following these charges would take, as
// items.AddRule learns it; nil when it would check each one.
func usualAmounts(charges []payeeCharge) *payee.Range {
	lo, hi, sum := charges[0].amount, charges[0].amount, 0.0
	for _, c := range charges {
		lo, hi, sum = min(lo, c.amount), max(hi, c.amount), sum+c.amount
	}
	if usual, ok := payee.Learn(lo, hi, sum/float64(len(charges))); ok {
		return &usual
	}
	return nil
}

// blocker is the item already following amounts that these charges' own
// would overlap, so that no item can follow them; nil when one can.
func (g *payeeGroup) blocker(charges []payeeCharge) *ItemOwner {
	usual := usualAmounts(charges)
	for _, part := range g.followed {
		if payee.Overlap(part.amounts(), usual) {
			return &part.Item
		}
	}
	return nil
}

func newBill(id uuid.UUID, newestFirst []payeeCharge, gap float64) Bill {
	return Bill{
		Payment:   newPayment(id, newestFirst, &gap),
		Item:      newestFirst[0].follower,
		ChargesOn: commonOwner(newestFirst),
	}
}

func newPayment(id uuid.UUID, newestFirst []payeeCharge, gap *float64) Payment {
	latest := newestFirst[0]
	return Payment{
		SeriesID:        id,
		Name:            latest.seriesNm,
		Amount:          latest.amount,
		AvgIntervalDays: gap,
		ChargeCount:     len(newestFirst),
		LastSeen:        latest.date.Format("2006-01-02"),
		SuggestedType:   SuggestItemType(latest.category, gap, false),
		ChecksEach:      usualAmounts(newestFirst) == nil,
		Charges:         chartCharges(newestFirst),
	}
}

// usualGap is the rhythm an item following uneven charges will get: their
// median gap, as items.refreshFromCharges measures it. nil when too few.
func usualGap(newestFirst []payeeCharge) *float64 {
	var gaps []float64
	for i := 1; i < len(newestFirst); i++ {
		if g := newestFirst[i-1].date.Sub(newestFirst[i].date).Hours() / 24; g >= 5 {
			gaps = append(gaps, g)
		}
	}
	if len(gaps) < 2 {
		return nil
	}
	sort.Float64s(gaps)
	return &gaps[(len(gaps)-1)/2]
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
