package wishes

// Wish money is set aside on accounts: every deposit names the account it
// stays in and is in that account's currency. A wish's progress is what its
// accounts hold for it, converted to the wish's currency at today's rate; an
// account's free money is its balance less what open wishes set aside, in
// its own currency - so neither the check nor "safe to spend" moves with
// exchange rates unless the money itself is in another currency.

import (
	"context"
	"database/sql"
	"errors"
	"math"
	"sort"
	"time"

	"github.com/devnyxie/relorum/balance"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/moneyfmt"
	"github.com/devnyxie/relorum/scope"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
)

var (
	errNotFound = errors.New("wish not found")
	// errAccount: the account isn't one the user's totals count, so money
	// set aside on it couldn't be measured against anything.
	errAccount = errors.New("pick one of your accounts")
	errUnrated = errors.New("no exchange rate covers that currency yet")
)

// snapshot is one user's wish money as of today.
type snapshot struct {
	today   time.Time
	primary string
	// wishCurrency and accountCurrency cover every wish and every account
	// holding wish money.
	wishCurrency    map[uuid.UUID]string
	accountCurrency map[uuid.UUID]string
	// held is wish -> account -> amount, in the account's currency.
	held  map[uuid.UUID]map[uuid.UUID]float64
	rates *fx.Table
}

func (s *Service) snapshot(ctx context.Context, userID uuid.UUID) (*snapshot, error) {
	sn := &snapshot{
		today:           user.Today(s.DB, userID),
		wishCurrency:    map[uuid.UUID]string{},
		accountCurrency: map[uuid.UUID]string{},
		held:            map[uuid.UUID]map[uuid.UUID]float64{},
	}
	if err := s.DB.QueryRow(`SELECT primary_currency FROM users WHERE id=$1`, userID).Scan(&sn.primary); err != nil {
		return nil, err
	}
	currencies := map[string]bool{sn.primary: true}

	wishRows, err := s.DB.Query(`SELECT id, currency FROM wishes WHERE user_id=$1`, userID)
	if err != nil {
		return nil, err
	}
	defer wishRows.Close()
	for wishRows.Next() {
		var id uuid.UUID
		var currency string
		if err := wishRows.Scan(&id, &currency); err != nil {
			return nil, err
		}
		sn.wishCurrency[id] = currency
		currencies[currency] = true
	}
	if err := wishRows.Err(); err != nil {
		return nil, err
	}

	heldRows, err := s.DB.Query(
		`SELECT c.wish_id, c.account_id, a.currency, SUM(c.amount)
		 FROM wish_contributions c
		 JOIN wishes g ON g.id = c.wish_id
		 JOIN accounts a ON a.id = c.account_id
		 WHERE g.user_id = $1
		 GROUP BY c.wish_id, c.account_id, a.currency`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer heldRows.Close()
	for heldRows.Next() {
		var wishID, accountID uuid.UUID
		var currency string
		var amount float64
		if err := heldRows.Scan(&wishID, &accountID, &currency, &amount); err != nil {
			return nil, err
		}
		sn.accountCurrency[accountID] = currency
		currencies[currency] = true
		if math.Abs(amount) < 0.005 {
			continue
		}
		if sn.held[wishID] == nil {
			sn.held[wishID] = map[uuid.UUID]float64{}
		}
		sn.held[wishID][accountID] = amount
	}
	if err := heldRows.Err(); err != nil {
		return nil, err
	}

	codes := make([]string, 0, len(currencies))
	for c := range currencies {
		codes = append(codes, c)
	}
	sn.rates, err = s.FX.LoadTable(ctx, sn.today, sn.today, codes)
	return sn, err
}

func (sn *snapshot) convert(amount float64, from, to string) (float64, bool) {
	rate, ok := sn.rates.Rate(from, to, sn.today)
	return amount * rate, ok
}

// progress is what the wish's accounts hold for it, in the wish's currency.
// Money in a currency no rate covers can't be counted.
func (sn *snapshot) progress(wishID uuid.UUID) float64 {
	var total float64
	for accountID, amount := range sn.held[wishID] {
		if v, ok := sn.convert(amount, sn.accountCurrency[accountID], sn.wishCurrency[wishID]); ok {
			total += v
		}
	}
	return total
}

// holdings lists the wish's accounts, largest share first.
func (sn *snapshot) holdings(wishID uuid.UUID) []holding {
	out := []holding{}
	for accountID, amount := range sn.held[wishID] {
		h := holding{AccountID: accountID, Amount: moneyfmt.FormatAmount(amount)}
		if v, ok := sn.convert(amount, sn.accountCurrency[accountID], sn.wishCurrency[wishID]); ok {
			formatted := moneyfmt.FormatAmount(v)
			h.InWishCurrency = &formatted
		}
		out = append(out, h)
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := sn.held[wishID][out[i].AccountID], sn.held[wishID][out[j].AccountID]
		if a != b {
			return a > b
		}
		return out[i].AccountID.String() < out[j].AccountID.String()
	})
	return out
}

// SetAside is what open wishes hold across the scope's accounts, in its
// currency - what "safe to spend" keeps back. Due auto-saves land first.
func (s *Service) SetAside(ctx context.Context, sc scope.Scope, rates balance.Rates, today time.Time) (float64, error) {
	if err := s.materializeDueSchedules(ctx, sc.UserID); err != nil {
		return 0, err
	}
	return balance.SetAside(s.DB, sc, rates, today)
}

// countedAccount is one of the user's accounts their totals include.
func countedAccount(db *sql.DB, userID, accountID uuid.UUID) (scope.Account, error) {
	sc, err := scope.All(db, userID)
	if err != nil {
		return scope.Account{}, err
	}
	for _, a := range sc.Accounts {
		if a.ID == accountID {
			return a, nil
		}
	}
	return scope.Account{}, errAccount
}

// free is what the account holds beyond what open wishes set aside, in its
// own currency.
func free(db *sql.DB, userID uuid.UUID, account scope.Account) (float64, error) {
	one := scope.Scope{UserID: userID, Currency: account.Currency, Accounts: []scope.Account{account}}
	balances, err := balance.ByAccount(db, one)
	if err != nil {
		return 0, err
	}
	held, err := balance.SetAsideByAccount(db, one)
	if err != nil {
		return 0, err
	}
	return balances[account.ID] - held[account.ID], nil
}

// overdrawn is an account a change would set aside more on than it has free.
type overdrawn struct {
	AccountID uuid.UUID `json:"accountId"`
	Free      string    `json:"free"`
	Currency  string    `json:"currency"`
}

// Money set aside can't be taken back by the bank, so setting aside more
// than an account has free comes back as a confirmation first; the caller
// retries with force once the user has seen it.
type reserveNeedsConfirmation struct {
	NeedsConfirmation bool        `json:"needsConfirmation"`
	Accounts          []overdrawn `json:"accounts"`
}

type holdingChange struct {
	accountID uuid.UUID
	delta     float64
}

func roundCents(v float64) float64 {
	return math.Round(v*100) / 100
}

// setAside records changes to what wishID holds on accounts, as one entry of
// source per changed account, after checking each increase against the
// account's free money. Accounts are locked (in id order, after the wish) so
// two changes can't both spend the same free money.
func (s *Service) setAside(userID, wishID uuid.UUID, changes []holdingChange, source string, force bool) (*reserveNeedsConfirmation, error) {
	tx, err := s.DB.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var locked uuid.UUID
	if err := tx.QueryRow(`SELECT id FROM wishes WHERE id=$1 AND user_id=$2 FOR UPDATE`, wishID, userID).Scan(&locked); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errNotFound
		}
		return nil, err
	}
	sort.Slice(changes, func(i, j int) bool { return changes[i].accountID.String() < changes[j].accountID.String() })

	var over []overdrawn
	for _, ch := range changes {
		if _, err := tx.Exec(`SELECT 1 FROM accounts WHERE id=$1 AND user_id=$2 FOR UPDATE`, ch.accountID, userID); err != nil {
			return nil, err
		}
		if ch.delta < 0 {
			continue
		}
		account, err := countedAccount(s.DB, userID, ch.accountID)
		if err != nil {
			return nil, err
		}
		available, err := free(s.DB, userID, account)
		if err != nil {
			return nil, err
		}
		if ch.delta > available+0.005 {
			over = append(over, overdrawn{AccountID: account.ID, Free: moneyfmt.FormatAmount(math.Max(available, 0)), Currency: account.Currency})
		}
	}
	if len(over) > 0 && !force {
		return &reserveNeedsConfirmation{NeedsConfirmation: true, Accounts: over}, nil
	}
	for _, ch := range changes {
		if _, err := tx.Exec(
			`INSERT INTO wish_contributions (wish_id, account_id, amount, source) VALUES ($1,$2,$3,$4)`,
			wishID, ch.accountID, ch.delta, source,
		); err != nil {
			return nil, err
		}
	}
	return nil, tx.Commit()
}

// holdingTargets turns the amounts wishID should hold per account into the
// changes from what it holds now. Accounts not named keep their amount.
func (s *Service) holdingTargets(wishID uuid.UUID, targets map[uuid.UUID]float64) ([]holdingChange, error) {
	rows, err := s.DB.Query(`SELECT account_id, SUM(amount) FROM wish_contributions WHERE wish_id=$1 GROUP BY account_id`, wishID)
	if err != nil {
		return nil, err
	}
	current, err := scanSums(rows)
	if err != nil {
		return nil, err
	}
	var changes []holdingChange
	for accountID, target := range targets {
		if delta := roundCents(target - current[accountID]); delta != 0 {
			changes = append(changes, holdingChange{accountID: accountID, delta: delta})
		}
	}
	return changes, nil
}

// accountAmount is an amount given either in the account's currency or in
// the wish's (converted at today's rate) - what a request names.
type accountAmount struct {
	Amount     *float64 `json:"amount"`
	WishAmount *float64 `json:"wishAmount"`
}

var errOneAmount = errors.New("give amount or wishAmount, not both")

// inAccount resolves a in accountID's currency.
func (s *Service) inAccount(ctx context.Context, userID, wishID, accountID uuid.UUID, a accountAmount) (float64, error) {
	switch {
	case (a.Amount == nil) == (a.WishAmount == nil):
		return 0, errOneAmount
	case a.Amount != nil:
		return roundCents(*a.Amount), nil
	}
	var wishCurrency, accountCurrency string
	err := s.DB.QueryRow(
		`SELECT g.currency, a.currency FROM wishes g JOIN accounts a ON a.user_id = g.user_id
		 WHERE g.id=$1 AND a.id=$2 AND g.user_id=$3`,
		wishID, accountID, userID,
	).Scan(&wishCurrency, &accountCurrency)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, errAccount
	}
	if err != nil {
		return 0, err
	}
	today := user.Today(s.DB, userID)
	rates, err := s.FX.LoadTable(ctx, today, today, []string{wishCurrency, accountCurrency})
	if err != nil {
		return 0, err
	}
	rate, ok := rates.Rate(wishCurrency, accountCurrency, today)
	if !ok {
		return 0, errUnrated
	}
	return roundCents(*a.WishAmount * rate), nil
}

func scanSums(rows *sql.Rows) (map[uuid.UUID]float64, error) {
	defer rows.Close()
	out := map[uuid.UUID]float64{}
	for rows.Next() {
		var id uuid.UUID
		var v float64
		if err := rows.Scan(&id, &v); err != nil {
			return nil, err
		}
		out[id] = v
	}
	return out, rows.Err()
}
