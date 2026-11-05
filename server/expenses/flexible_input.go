package expenses

import (
	"database/sql"
	"time"

	"github.com/devnyxie/relorum/flexible"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/income"
	"github.com/devnyxie/relorum/scope"
)

// flexibleHistoryDays of transactions feed the projection: enough for a
// bill's last three charges and the pay schedule's recent record.
const flexibleHistoryDays = 200

// flexibleInput is what Flexible knows about the scope today, plus the
// names its breakdown shows for bills.
type flexibleInput struct {
	known     flexible.Known
	billNames map[string]string
	// today is the calendar day; known.Today trails it while sync lags.
	today time.Time
	// syncedAt is the scope's oldest bank sync; zero when none of its
	// accounts sync (manual only, or not synced yet).
	syncedAt time.Time
}

// flexibleKnown reads the scope's booked transactions in its currency,
// labels each tracked bill's charges with the bill, and which credits are
// pay from the user's income setup. currentBalance is the scope's balance
// today (balance.Current).
func (s *Service) flexibleKnown(sc scope.Scope, rates *fx.Table, today time.Time, currentBalance float64) (flexibleInput, error) {
	in := flexibleInput{billNames: map[string]string{}, today: dateOnly(today)}
	k := &in.known
	k.Today, k.Balance = dateOnly(today), currentBalance

	var err error
	if k.Setup.Income, err = income.Setup(s.DB, sc.UserID); err != nil {
		return in, err
	}
	if k.Setup.Bills, err = s.billSetups(sc, in.billNames); err != nil {
		return in, err
	}
	if k.Txns, err = s.flexibleTxns(sc, rates, today); err != nil {
		return in, err
	}
	var synced sql.NullTime
	if err := s.DB.QueryRow(
		`SELECT min(last_synced_at) FROM accounts WHERE id = ANY($1::uuid[])`, uuidStrings(sc.IDs()),
	).Scan(&synced); err != nil {
		return in, err
	}
	if synced.Valid {
		in.syncedAt = synced.Time
	}
	flexible.ClaimPay(k.Txns, k.Setup.Income)
	// The projection starts where the bank data ends. Measured to today
	// while sync lags, unsynced days would read as days without spending
	// and bills not yet seen as stopped - both promising too much. Days
	// with nothing booked at all cost a day or two of caution, no more.
	if n := len(k.Txns); n > 0 && k.Txns[n-1].Date.Before(k.Today) {
		k.Today = k.Txns[n-1].Date
	}
	return in, nil
}

// billSetups are the user's bills - subscriptions and obligations - with
// the interval they set and whether a subscription was cancelled.
func (s *Service) billSetups(sc scope.Scope, names map[string]string) ([]flexible.BillSetup, error) {
	rows, err := s.DB.Query(
		`SELECT ti.id, ti.name, COALESCE(cs.interval_days, 0),
		        EXISTS (SELECT 1 FROM subscription_cancellations c WHERE c.item_id = ti.id AND c.resubscribed_on IS NULL)
		 FROM tracked_items ti
		 LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
		 WHERE ti.user_id = $1 AND ti.type IN ('subscription', 'obligation')`,
		sc.UserID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []flexible.BillSetup
	for rows.Next() {
		var b flexible.BillSetup
		var name string
		if err := rows.Scan(&b.ID, &name, &b.IntervalDays, &b.Ended); err != nil {
			return nil, err
		}
		names[b.ID] = name
		out = append(out, b)
	}
	return out, rows.Err()
}

// flexibleTxns are the scope's booked transactions of the last
// flexibleHistoryDays, oldest first, in the scope's currency at each day's
// rate. A charge a bill owns is labelled with it.
func (s *Service) flexibleTxns(sc scope.Scope, rates *fx.Table, today time.Time) ([]flexible.Txn, error) {
	rows, err := s.DB.Query(
		`SELECT t.booking_date, t.amount, t.credit_debit, t.currency, t.series_id::text, ti.id::text
		 FROM bank_transactions t
		 LEFT JOIN item_events e ON e.transaction_id = t.id
		 LEFT JOIN tracked_items ti ON ti.id = e.item_id AND ti.type IN ('subscription', 'obligation')
		 WHERE t.account_id = ANY($1::uuid[]) AND t.booking_date IS NOT NULL
		   AND t.booking_date > $2::date AND t.booking_date <= $3::date
		   AND (t.status IS NULL OR t.status IN ('', 'BOOK'))
		 ORDER BY t.booking_date, COALESCE(t.day_seq, 0), t.id`,
		uuidStrings(sc.IDs()), today.AddDate(0, 0, -flexibleHistoryDays).Format(time.DateOnly), today.Format(time.DateOnly),
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []flexible.Txn
	for rows.Next() {
		var t flexible.Txn
		var amount float64
		var creditDebit, currency string
		var series, bill sql.NullString
		if err := rows.Scan(&t.Date, &amount, &creditDebit, &currency, &series, &bill); err != nil {
			return nil, err
		}
		rate, ok := rates.Rate(currency, sc.Currency, t.Date)
		if !ok {
			continue
		}
		t.Date = flexible.DateOf(t.Date)
		t.Amount = amount * rate
		if creditDebit == "DBIT" {
			t.Amount = -t.Amount
		}
		t.Series, t.Bill = series.String, bill.String
		out = append(out, t)
	}
	return out, rows.Err()
}
