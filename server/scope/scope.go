// Package scope says which bank accounts a money figure covers and the
// currency it is expressed in: every account in the user's primary currency
// (All - the Overview, and the only scope money facts like wishes use), or
// one bank's accounts (Bank). Accounts in a currency no exchange rate covers
// can't be added to anything and are listed instead of silently dropped.
package scope

import (
	"database/sql"
	"errors"

	"github.com/google/uuid"
)

type Account struct {
	ID       uuid.UUID
	Currency string
	// Manual: the user states its balance; no bank reports it.
	Manual bool
}

type Scope struct {
	UserID   uuid.UUID
	Currency string
	// Primary is the user's primary currency; a bank's figures may be in
	// the bank's own instead.
	Primary string
	// Accounts are the ones the figures include.
	Accounts []Account
	// Excluded are in a currency no rate source covers.
	Excluded []Account
}

var ErrNotFound = errors.New("scope: no such bank")

// All is every account the user has, in their primary currency.
func All(db *sql.DB, userID uuid.UUID) (Scope, error) {
	return build(db, userID, uuid.NullUUID{})
}

// Bank is one connection's accounts: in their own currency when they share
// one, otherwise converted to the primary currency.
func Bank(db *sql.DB, userID, connectionID uuid.UUID) (Scope, error) {
	return build(db, userID, uuid.NullUUID{UUID: connectionID, Valid: true})
}

func build(db *sql.DB, userID uuid.UUID, connection uuid.NullUUID) (Scope, error) {
	var primary string
	if err := db.QueryRow(`SELECT primary_currency FROM users WHERE id = $1`, userID).Scan(&primary); err != nil {
		return Scope{}, err
	}
	if connection.Valid {
		var owned bool
		if err := db.QueryRow(`SELECT EXISTS(SELECT 1 FROM bank_connections WHERE id = $1 AND user_id = $2)`, connection.UUID, userID).Scan(&owned); err != nil {
			return Scope{}, err
		}
		if !owned {
			return Scope{}, ErrNotFound
		}
	}

	// A bank's accounts count while it's connected; manual ones always count
	// toward the user's total and belong to no bank.
	rows, err := db.Query(
		`SELECT a.id, a.currency, a.kind = 'manual', EXISTS(SELECT 1 FROM fx_daily d WHERE d.currency = a.currency)
		 FROM accounts a
		 LEFT JOIN bank_connections bc ON bc.id = a.connection_id
		 WHERE a.user_id = $1
		   AND ($2::uuid IS NULL AND (a.kind = 'manual' OR bc.id IS NOT NULL) OR bc.id = $2)
		 ORDER BY a.created_at, a.id`,
		userID, connection,
	)
	if err != nil {
		return Scope{}, err
	}
	defer rows.Close()
	type row struct {
		account Account
		rated   bool
	}
	var all []row
	currencies := map[string]bool{}
	for rows.Next() {
		var r row
		if err := rows.Scan(&r.account.ID, &r.account.Currency, &r.account.Manual, &r.rated); err != nil {
			return Scope{}, err
		}
		all = append(all, r)
		currencies[r.account.Currency] = true
	}
	if err := rows.Err(); err != nil {
		return Scope{}, err
	}

	s := Scope{UserID: userID, Currency: primary, Primary: primary}
	if connection.Valid && len(currencies) == 1 {
		for c := range currencies {
			s.Currency = c
		}
	}
	var targetRated bool
	if err := db.QueryRow(`SELECT EXISTS(SELECT 1 FROM fx_daily WHERE currency = $1)`, s.Currency).Scan(&targetRated); err != nil {
		return Scope{}, err
	}
	for _, r := range all {
		if r.account.Currency == s.Currency || (r.rated && targetRated) {
			s.Accounts = append(s.Accounts, r.account)
		} else {
			s.Excluded = append(s.Excluded, r.account)
		}
	}
	return s, nil
}

// IDs are the included accounts.
func (s Scope) IDs() []uuid.UUID {
	out := make([]uuid.UUID, len(s.Accounts))
	for i, a := range s.Accounts {
		out[i] = a.ID
	}
	return out
}

// Converted reports whether any figure mixes in another currency, so the
// UI marks it approximate.
func (s Scope) Converted() bool {
	for _, a := range s.Accounts {
		if a.Currency != s.Currency {
			return true
		}
	}
	return false
}

// CurrencyOf is an included account's own currency.
func (s Scope) CurrencyOf(accountID uuid.UUID) (string, bool) {
	for _, a := range s.Accounts {
		if a.ID == accountID {
			return a.Currency, true
		}
	}
	return "", false
}

// Currencies are every currency the scope's figures touch: its own and each
// included account's - what a rate table for it must cover.
func (s Scope) Currencies() []string {
	seen := map[string]bool{s.Currency: true}
	out := []string{s.Currency}
	for _, a := range s.Accounts {
		if !seen[a.Currency] {
			seen[a.Currency] = true
			out = append(out, a.Currency)
		}
	}
	return out
}
