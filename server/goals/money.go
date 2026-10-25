package goals

// Goal money is set aside on accounts: every deposit names the account it
// stays in and is in that account's currency. A goal's progress is what its
// accounts hold for it, converted to the goal's currency at today's rate; an
// account's free money is its balance less what open goals set aside, in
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
	errGoalNotFound = errors.New("goal not found")
	// errAccount: the account isn't one the user's totals count, so money
	// set aside on it couldn't be measured against anything.
	errAccount = errors.New("pick one of your accounts")
	errUnrated = errors.New("no exchange rate covers that currency yet")
)

// snapshot is one user's goal money as of today.
type snapshot struct {
	today   time.Time
	primary string
	// goalCurrency and accountCurrency cover every goal and every account
	// holding goal money.
	goalCurrency    map[uuid.UUID]string
	accountCurrency map[uuid.UUID]string
	// held is goal -> account -> amount, in the account's currency.
	held  map[uuid.UUID]map[uuid.UUID]float64
	rates *fx.Table
}

func (s *Service) snapshot(ctx context.Context, userID uuid.UUID) (*snapshot, error) {
	sn := &snapshot{
		today:           user.Today(s.DB, userID),
		goalCurrency:    map[uuid.UUID]string{},
		accountCurrency: map[uuid.UUID]string{},
		held:            map[uuid.UUID]map[uuid.UUID]float64{},
	}
	if err := s.DB.QueryRow(`SELECT primary_currency FROM users WHERE id=$1`, userID).Scan(&sn.primary); err != nil {
		return nil, err
	}
	currencies := map[string]bool{sn.primary: true}

	goalRows, err := s.DB.Query(`SELECT id, currency FROM goals WHERE user_id=$1`, userID)
	if err != nil {
		return nil, err
	}
	defer goalRows.Close()
	for goalRows.Next() {
		var id uuid.UUID
		var currency string
		if err := goalRows.Scan(&id, &currency); err != nil {
			return nil, err
		}
		sn.goalCurrency[id] = currency
		currencies[currency] = true
	}
	if err := goalRows.Err(); err != nil {
		return nil, err
	}

	heldRows, err := s.DB.Query(
		`SELECT c.goal_id, c.account_id, a.currency, SUM(c.amount)
		 FROM goal_contributions c
		 JOIN goals g ON g.id = c.goal_id
		 JOIN accounts a ON a.id = c.account_id
		 WHERE g.user_id = $1
		 GROUP BY c.goal_id, c.account_id, a.currency`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer heldRows.Close()
	for heldRows.Next() {
		var goalID, accountID uuid.UUID
		var currency string
		var amount float64
		if err := heldRows.Scan(&goalID, &accountID, &currency, &amount); err != nil {
			return nil, err
		}
		sn.accountCurrency[accountID] = currency
		currencies[currency] = true
		if math.Abs(amount) < 0.005 {
			continue
		}
		if sn.held[goalID] == nil {
			sn.held[goalID] = map[uuid.UUID]float64{}
		}
		sn.held[goalID][accountID] = amount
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

// progress is what the goal's accounts hold for it, in the goal's currency.
// Money in a currency no rate covers can't be counted.
func (sn *snapshot) progress(goalID uuid.UUID) float64 {
	var total float64
	for accountID, amount := range sn.held[goalID] {
		if v, ok := sn.convert(amount, sn.accountCurrency[accountID], sn.goalCurrency[goalID]); ok {
			total += v
		}
	}
	return total
}

// holdings lists the goal's accounts, largest share first.
func (sn *snapshot) holdings(goalID uuid.UUID) []holding {
	out := []holding{}
	for accountID, amount := range sn.held[goalID] {
		h := holding{AccountID: accountID, Amount: moneyfmt.FormatAmount(amount)}
		if v, ok := sn.convert(amount, sn.accountCurrency[accountID], sn.goalCurrency[goalID]); ok {
			formatted := moneyfmt.FormatAmount(v)
			h.InGoalCurrency = &formatted
		}
		out = append(out, h)
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := sn.held[goalID][out[i].AccountID], sn.held[goalID][out[j].AccountID]
		if a != b {
			return a > b
		}
		return out[i].AccountID.String() < out[j].AccountID.String()
	})
	return out
}

// SetAside is what open goals hold across the scope's accounts, in its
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

// free is what the account holds beyond what open goals set aside, in its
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

// setAside records changes to what goalID holds on accounts, as one entry of
// source per changed account, after checking each increase against the
// account's free money. Accounts are locked (in id order, after the goal) so
// two changes can't both spend the same free money.
func (s *Service) setAside(userID, goalID uuid.UUID, changes []holdingChange, source string, force bool) (*reserveNeedsConfirmation, error) {
	tx, err := s.DB.Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var locked uuid.UUID
	if err := tx.QueryRow(`SELECT id FROM goals WHERE id=$1 AND user_id=$2 FOR UPDATE`, goalID, userID).Scan(&locked); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errGoalNotFound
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
			`INSERT INTO goal_contributions (goal_id, account_id, amount, source) VALUES ($1,$2,$3,$4)`,
			goalID, ch.accountID, ch.delta, source,
		); err != nil {
			return nil, err
		}
	}
	return nil, tx.Commit()
}

// holdingTargets turns the amounts goalID should hold per account into the
// changes from what it holds now. Accounts not named keep their amount.
func (s *Service) holdingTargets(goalID uuid.UUID, targets map[uuid.UUID]float64) ([]holdingChange, error) {
	rows, err := s.DB.Query(`SELECT account_id, SUM(amount) FROM goal_contributions WHERE goal_id=$1 GROUP BY account_id`, goalID)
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
// the goal's (converted at today's rate) - what a request names.
type accountAmount struct {
	Amount     *float64 `json:"amount"`
	GoalAmount *float64 `json:"goalAmount"`
}

var errOneAmount = errors.New("give amount or goalAmount, not both")

// inAccount resolves a in accountID's currency.
func (s *Service) inAccount(ctx context.Context, userID, goalID, accountID uuid.UUID, a accountAmount) (float64, error) {
	switch {
	case (a.Amount == nil) == (a.GoalAmount == nil):
		return 0, errOneAmount
	case a.Amount != nil:
		return roundCents(*a.Amount), nil
	}
	var goalCurrency, accountCurrency string
	err := s.DB.QueryRow(
		`SELECT g.currency, a.currency FROM goals g JOIN accounts a ON a.user_id = g.user_id
		 WHERE g.id=$1 AND a.id=$2 AND g.user_id=$3`,
		goalID, accountID, userID,
	).Scan(&goalCurrency, &accountCurrency)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, errAccount
	}
	if err != nil {
		return 0, err
	}
	today := user.Today(s.DB, userID)
	rates, err := s.FX.LoadTable(ctx, today, today, []string{goalCurrency, accountCurrency})
	if err != nil {
		return 0, err
	}
	rate, ok := rates.Rate(goalCurrency, accountCurrency, today)
	if !ok {
		return 0, errUnrated
	}
	return roundCents(*a.GoalAmount * rate), nil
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
