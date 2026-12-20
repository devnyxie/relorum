// Package demo seeds fictional accounts for local development and for the
// screenshots in the docs. Every name, amount and transaction is made up.
package demo

import (
	"database/sql"
	"errors"
	"fmt"
	"log"
	"time"

	"github.com/devnyxie/relorum/bank"
	"github.com/devnyxie/relorum/income"
	"github.com/devnyxie/relorum/items"
	"github.com/devnyxie/relorum/merchants"
	"github.com/devnyxie/relorum/palette"
	"github.com/devnyxie/relorum/tags"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
)

const Password = "devpassword123"

type account struct {
	slug, email, firstName, lastName, country, currency, timezone string
	banks                                                         []demoBank
	// cash is what's in the wallet, a manual account in currency.
	cash float64
}

// demoBank is one connected bank with one account; its history is
// History's, amounts times scale.
type demoBank struct {
	name, country, iban, currency, customName string
	scale                                     float64
}

// The PLN account is the showcase; the others exercise other currencies end
// to end: EUR with two banks in two currencies (one renamed), RUB without a
// bank.
var accounts = []account{
	{"demo", "demo@relorum.local", "Alex", "Nowak", "PL", "PLN", "Europe/Warsaw", []demoBank{{"Demo Bank Polska", "PL", "PL00000000000000000000000000", "PLN", "", 1}}, 450},
	{"demo-eur", "demo-eur@relorum.local", "Lena", "Weber", "DE", "EUR", "Europe/Berlin", []demoBank{
		{"Demo Bank Berlin", "DE", "DE00000000000000000000", "EUR", "", 0.25},
		{"Revolut", "LT", "LT000000000000000000", "PLN", "Travel card", 0.4},
	}, 120},
	{"demo-rub", "demo-rub@relorum.local", "Ivan", "Petrov", "US", "RUB", "Europe/Moscow", nil, 25000},
}

type Seeder struct {
	DB   *sql.DB
	Bank *bank.Service
}

// Seed creates every demo account that doesn't exist yet; existing ones are
// left alone, so running it on every boot is safe.
func (s Seeder) Seed() error {
	for _, a := range accounts {
		if err := s.seedAccount(a); err != nil {
			return err
		}
	}
	return nil
}

// Reset deletes the demo accounts (their data cascades) so the next Seed
// rebuilds them with history ending yesterday.
func (s Seeder) Reset() error {
	for _, a := range accounts {
		if _, err := s.DB.Exec(`DELETE FROM users WHERE email=$1`, a.email); err != nil {
			return err
		}
	}
	return nil
}

func (s Seeder) seedAccount(a account) error {
	var exists bool
	if err := s.DB.QueryRow(`SELECT EXISTS(SELECT 1 FROM users WHERE email=$1)`, a.email).Scan(&exists); err != nil {
		return err
	}
	if exists {
		return nil
	}

	userID := uuid.New()
	hash, err := bcrypt.GenerateFromPassword([]byte(Password), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	now := time.Now().UTC()
	// On a fresh development database the first demo account runs it, so
	// the owner's pages are reachable without signing up.
	if _, err := s.DB.Exec(
		`INSERT INTO users (id, email, first_name, last_name, password_hash, country, primary_currency, timezone, created_at, setup_completed_at, email_verified_at, role)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, CASE WHEN EXISTS (SELECT 1 FROM users WHERE role = 'owner') THEN 'member' ELSE 'owner' END::user_role)`,
		userID, a.email, a.firstName, a.lastName, string(hash), a.country, a.currency, a.timezone, now, now, now,
	); err != nil {
		return err
	}

	for i, b := range a.banks {
		if err := s.seedBank(userID, a, i, b); err != nil {
			return err
		}
	}
	if err := s.cashAccount(userID, a.currency, a.cash); err != nil {
		return err
	}
	if err := s.seedItems(userID, len(a.banks) > 0); err != nil {
		return err
	}
	if err := s.seedWishes(userID); err != nil {
		return err
	}
	if len(a.banks) > 0 {
		if err := s.seedIncome(userID); err != nil {
			return err
		}
	}
	log.Printf("Seeded demo account - sign in as %s / %s", a.email, Password)
	return nil
}

func (s Seeder) seedBank(userID uuid.UUID, a account, i int, b demoBank) error {
	connID, accID := uuid.New(), uuid.New()
	now := time.Now().UTC()
	if _, err := s.DB.Exec(
		`INSERT INTO bank_connections (id, user_id, aspsp_name, custom_name, aspsp_country, session_id, status, created_at) VALUES ($1,$2,$3,NULLIF($4, ''),$5,$6,'active',$7)`,
		connID, userID, b.name, b.customName, b.country, fmt.Sprintf("demo-session-%s-%d", a.slug, i), now,
	); err != nil {
		return err
	}
	color, err := palette.Accounts.Next(s.DB, userID)
	if err != nil {
		return err
	}
	if _, err := s.DB.Exec(
		`INSERT INTO accounts (kind, id, connection_id, user_id, account_uid, iban, name, currency, color, created_at) VALUES ('bank', $1,$2,$3,$4,$5,'Main Account',$6,$7,$8)`,
		accID, connID, userID, fmt.Sprintf("demo-account-%s-%d", a.slug, i), b.iban, b.currency, color, now,
	); err != nil {
		return err
	}
	txns := Scaled(History(now, b.currency, a.firstName+" "+a.lastName), b.scale)
	if _, err := s.Bank.ImportTransactions(userID, accID, txns); err != nil {
		return err
	}
	return s.reportUncategorized(userID)
}

// reportUncategorized logs what the merchant catalogue didn't recognize: a
// catalogue change that leaves a gap in the demo should be visible.
func (s Seeder) reportUncategorized(userID uuid.UUID) error {
	var left []string
	rows, err := s.DB.Query(
		`SELECT DISTINCT COALESCE(t.counterparty_name, t.description, '?') FROM transactions t JOIN accounts a ON a.id = t.account_id
		 WHERE a.user_id = $1 AND t.category = $2`,
		userID, merchants.Uncategorized,
	)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err == nil {
			left = append(left, name)
		}
	}
	if len(left) > 0 {
		log.Printf("Demo seed: uncategorized merchants: %v", left)
	}
	return rows.Err()
}

func (s Seeder) seedItems(userID uuid.UUID, hasBank bool) error {
	now := time.Now().UTC()
	days := func(offsets ...int) []time.Time {
		dates := make([]time.Time, len(offsets))
		for i, o := range offsets {
			dates[i] = now.AddDate(0, 0, -o)
		}
		return dates
	}

	if hasBank {
		linked := []struct {
			name, itemType, tag string
			bill                Bill
		}{
			{"Rent", "obligation", "Home", BillRent},
			{"Home internet", "obligation", "Home", BillInternet},
			{"Electricity", "obligation", "Home", BillElectricity},
			{"Loan installment", "obligation", "Finance", BillLoan},
			{"Phone plan", "subscription", "Home", BillMobile},
			{"Netflix", "subscription", "Digital", BillNetflix},
			{"Spotify", "subscription", "Digital", BillSpotify},
		}
		for _, l := range linked {
			if err := s.seedBankLinkedItem(userID, l.name, l.itemType, l.tag, l.bill); err != nil {
				return err
			}
		}
		// The loan has a handful of payments left.
		if err := s.endItem(userID, "Loan installment", items.EndingInput{EndsOn: now.AddDate(0, 5, 0), PaidOff: true}); err != nil {
			return err
		}
	} else {
		last := time.Date(now.Year(), now.Month(), 3, 0, 0, 0, 0, time.UTC)
		if last.After(now) {
			last = last.AddDate(0, -1, 0)
		}
		if err := s.seedManualItem(userID, "Gym membership", "obligation", "Health", 30, nil,
			[]float64{39, 39, 39}, []time.Time{last.AddDate(0, -2, 0), last.AddDate(0, -1, 0), last}); err != nil {
			return err
		}
	}

	stock := []struct {
		name, itemType, tag string
		avg, lo, hi         int
		prices              []float64
		dates               []time.Time
	}{
		{"Coffee beans", "consumable", "Groceries", 21, 18, 26, []float64{54.99, 59.99, 54.99, 62.5, 59.99}, days(110, 88, 65, 44, 21)},
		{"Toothpaste", "consumable", "Health", 30, 25, 35, []float64{14.99, 16.49, 14.99, 15.99}, days(120, 90, 61, 29)},
		{"Contact lenses", "consumable", "Health", 30, 28, 31, []float64{119, 119, 125, 125}, days(118, 89, 59, 30)},
		{"Water filter", "durable", "Home", 90, 75, 105, []float64{42.99, 44.99}, days(178, 88)},
		{"Running shoes", "durable", "Health", 300, 240, 330, []float64{549, 599}, days(560, 260)},
	}
	for _, it := range stock {
		r := [2]int{it.lo, it.hi}
		if err := s.seedManualItem(userID, it.name, it.itemType, it.tag, it.avg, &r, it.prices, it.dates); err != nil {
			return err
		}
	}

	// Something already over: a phone paid off in instalments.
	paid := days(150, 120, 90, 60)
	if err := s.seedManualItem(userID, "Phone instalments", "obligation", "Finance", 30, nil, []float64{89, 89, 89, 89}, paid); err != nil {
		return err
	}
	return s.endItem(userID, "Phone instalments", items.EndingInput{EndsOn: paid[len(paid)-1], PaidOff: true})
}

// endItem ends the user's item by its name, skipping one the seed left out.
func (s Seeder) endItem(userID uuid.UUID, name string, in items.EndingInput) error {
	var itemID uuid.UUID
	err := s.DB.QueryRow(`SELECT id FROM tracked_items WHERE user_id=$1 AND name=$2`, userID, name).Scan(&itemID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	in.EndsOn = in.EndsOn.Truncate(24 * time.Hour)
	return items.End(s.DB, userID, itemID, in, user.Today(s.DB, userID))
}

// seedIncome confirms the salary Relorum suggests from the bank history,
// as a user setting up Flexible would.
func (s Seeder) seedIncome(userID uuid.UUID) error {
	suggestions, err := income.Suggestions(s.DB, userID, user.Today(s.DB, userID))
	if err != nil {
		return err
	}
	if len(suggestions) == 0 {
		log.Printf("Demo seed: no income suggested for %s, Flexible stays unset", userID)
		return nil
	}
	_, err = income.Save(s.DB, userID, suggestions[0].Source)
	return err
}

// seedWishes: a short wishlist - a laptop being saved for (a few top-ups
// and a monthly auto-save, set aside on the user's account in their
// currency, a bank one if they have one), one waiting out a price drop, a
// cheap one and one let go.
func (s Seeder) seedWishes(userID uuid.UUID) error {
	var currency string
	if err := s.DB.QueryRow(`SELECT primary_currency FROM users WHERE id=$1`, userID).Scan(&currency); err != nil {
		return err
	}
	var accountID uuid.UUID
	if err := s.DB.QueryRow(
		`SELECT id FROM accounts WHERE user_id=$1 AND currency=$2 ORDER BY kind = 'manual', created_at LIMIT 1`, userID, currency,
	).Scan(&accountID); err != nil {
		return err
	}
	type seedPrice struct {
		amount  float64
		daysAgo int
	}
	now := time.Now().UTC()
	for _, w := range []struct {
		name, icon, priority string
		waitDays             int
		saving, dropped      bool
		prices               []seedPrice
	}{
		{name: "New laptop", icon: "brand:apple", priority: "high", saving: true, prices: []seedPrice{{5500, 95}}},
		{name: "Espresso machine", icon: "lucide:coffee", priority: "normal", waitDays: 9, prices: []seedPrice{{1400, 40}, {1190, 3}}},
		{name: "Trail running shoes", icon: "lucide:footprints", priority: "low", prices: []seedPrice{{420, 12}}},
		{name: "Smartwatch", icon: "lucide:watch", priority: "normal", dropped: true, prices: []seedPrice{{1600, 60}}},
	} {
		var id uuid.UUID
		var decideAfter any
		if w.waitDays > 0 {
			decideAfter = now.AddDate(0, 0, w.waitDays)
		}
		if err := s.DB.QueryRow(
			`INSERT INTO wishes (user_id, name, icon_key, priority, decide_after, currency, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
			userID, w.name, w.icon, w.priority, decideAfter, currency, now.AddDate(0, 0, -w.prices[0].daysAgo),
		).Scan(&id); err != nil {
			return err
		}
		for _, p := range w.prices {
			if _, err := s.DB.Exec(
				`INSERT INTO wish_prices (wish_id, recorded_on, amount) VALUES ($1,$2,$3)`, id, now.AddDate(0, 0, -p.daysAgo), p.amount,
			); err != nil {
				return err
			}
		}
		if w.saving {
			if err := s.seedSaving(id, accountID, now); err != nil {
				return err
			}
		}
		if w.dropped {
			if _, err := s.DB.Exec(
				`INSERT INTO wish_outcomes (wish_id, user_id, kind, decided_on) VALUES ($1,$2,'dropped',$3)`, id, userID, now.AddDate(0, 0, -20),
			); err != nil {
				return err
			}
		}
	}
	return nil
}

func (s Seeder) seedSaving(wishID, accountID uuid.UUID, now time.Time) error {
	for _, c := range []struct {
		amount  float64
		daysAgo int
	}{{500, 74}, {400, 45}, {600, 16}} {
		if _, err := s.DB.Exec(
			`INSERT INTO wish_contributions (wish_id, account_id, amount, occurred_at, source) VALUES ($1, $2, $3, $4, 'manual')`,
			wishID, accountID, c.amount, now.AddDate(0, 0, -c.daysAgo),
		); err != nil {
			return err
		}
	}
	_, err := s.DB.Exec(
		`INSERT INTO wish_schedules (wish_id, account_id, amount, day_of_month, mode, last_fired_month) VALUES ($1, $2, 400, 1, 'fixed', $3)`,
		wishID, accountID, time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC),
	)
	return err
}

func (s Seeder) cashAccount(userID uuid.UUID, currency string, amount float64) error {
	id := uuid.New()
	color, err := palette.Accounts.Next(s.DB, userID)
	if err != nil {
		return err
	}
	if _, err := s.DB.Exec(
		`INSERT INTO accounts (kind, id, user_id, name, currency, color, created_at) VALUES ('manual', $1, $2, 'Cash', $3, $4, now())`,
		id, userID, currency, color,
	); err != nil {
		return err
	}
	_, err = s.DB.Exec(`INSERT INTO account_balance_entries (account_id, recorded_on, amount) VALUES ($1, current_date, $2)`, id, amount)
	return err
}

// seedManualItem logs eventDates by hand. stockRange (min, max days) makes it
// a stock item; without it the item keeps a fixed avgDays cadence.
func (s Seeder) seedManualItem(userID uuid.UUID, name, itemType, tag string, avgDays int, stockRange *[2]int, prices []float64, eventDates []time.Time) error {
	itemID := uuid.New()
	if _, err := s.DB.Exec(
		`INSERT INTO tracked_items (id, user_id, name, type, created_at, currency) SELECT $1,$2,$3,$4,$5,primary_currency FROM users WHERE id=$2`,
		itemID, userID, name, itemType, time.Now().UTC(),
	); err != nil {
		return err
	}
	if err := s.tag(userID, itemID, tag); err != nil {
		return err
	}
	var err error
	if stockRange != nil {
		_, err = s.DB.Exec(`INSERT INTO item_stock_profiles (item_id, interval_min_days, interval_max_days, last_logged) VALUES ($1,$2,$3,$4)`,
			itemID, stockRange[0], stockRange[1], eventDates[len(eventDates)-1])
	} else {
		_, err = s.DB.Exec(`INSERT INTO item_cadence_schedules (item_id, interval_days, anchor_date) VALUES ($1,$2,$3)`, itemID, avgDays, eventDates[0])
	}
	if err != nil {
		return err
	}
	kind := items.EventKindForType(itemType)
	for i, d := range eventDates {
		if _, err := s.DB.Exec(
			`INSERT INTO item_events (id, item_id, occurred_at, kind, price, created_at) VALUES ($1,$2,$3,$4,$5,now())`,
			uuid.New(), itemID, d, kind, prices[i],
		); err != nil {
			return err
		}
	}
	return nil
}

func (s Seeder) tag(userID, itemID uuid.UUID, name string) error {
	t, err := tags.FindOrCreate(s.DB, userID, name)
	if err != nil {
		return err
	}
	return tags.SetForItem(s.DB, userID, itemID, []uuid.UUID{t.ID})
}

// seedBankLinkedItem follows bill's payment series the way an item started
// from the bank does; the import must already have clustered the bill.
func (s Seeder) seedBankLinkedItem(userID uuid.UUID, name, itemType, tag string, bill Bill) error {
	fp := merchants.Fingerprint(merchants.LoadMerchantPatterns(), bill.Party, bill.Purpose, bill.Direction())
	var seriesID uuid.UUID
	if err := s.DB.QueryRow(
		`SELECT id FROM payment_series WHERE user_id=$1 AND fingerprint=$2 ORDER BY occurrence_count DESC LIMIT 1`, userID, fp,
	).Scan(&seriesID); err != nil {
		log.Printf("Demo seed: no payment series for %s (%s): %v", name, fp, err)
		return nil
	}
	tx, err := s.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	source := items.BankSource{SeriesID: uuid.NullUUID{UUID: seriesID, Valid: true}}
	itemID, err := items.CreateFromBank(tx, userID, itemType, name, sql.NullString{}, 30, 25, 35, "auto", source, user.Today(s.DB, userID))
	if err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	return s.tag(userID, itemID, tag)
}
