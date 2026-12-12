package bank

import (
	"context"
	"database/sql"
	"encoding/json"
	"log"
	"time"

	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/palette"
	"github.com/google/uuid"
)

// storeSession records a newly authorized session as a connection. An
// account the user already has (same identification_hash) moves onto it,
// history intact, instead of being duplicated; a connection left with no
// accounts by that - the one being renewed - is revoked and removed.
func (s *Service) storeSession(userID uuid.UUID, aspspName, aspspCountry string, session *Session, rawSession []byte) (uuid.UUID, error) {
	// Enable Banking only ever sends an account's full details inline in
	// this one-time session response, with no endpoint to re-fetch them
	// later - captured now for ExportEnableBanking to use.
	var raw struct {
		Accounts []json.RawMessage `json:"accounts"`
	}
	_ = json.Unmarshal(rawSession, &raw)

	for i := range session.Accounts {
		if session.Accounts[i].Currency == "" {
			session.Accounts[i].Currency = s.currencyFromBalances(userID, session.Accounts[i].UID)
		}
	}

	tx, err := s.DB.Begin()
	if err != nil {
		return uuid.Nil, err
	}
	defer tx.Rollback()

	connID := uuid.New()
	now := time.Now().UTC()
	validUntil := session.Access.ValidUntil
	if validUntil.IsZero() {
		validUntil = now.Add(defaultConsent)
	}
	if _, err := tx.Exec(
		`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, status, valid_until, created_at)
		 VALUES ($1, $2, $3, $4, $5, 'active', $6, $7)`,
		connID, userID, aspspName, aspspCountry, session.SessionID, validUntil.UTC(), now,
	); err != nil {
		return uuid.Nil, err
	}

	for i, acc := range session.Accounts {
		var info []byte
		if i < len(raw.Accounts) {
			info = raw.Accounts[i]
		}
		if err := attachAccount(tx, userID, connID, acc, info, now); err != nil {
			return uuid.Nil, err
		}
	}

	staleSessions, err := removeEmptyConnections(tx, userID, connID)
	if err != nil {
		return uuid.Nil, err
	}
	if err := tx.Commit(); err != nil {
		return uuid.Nil, err
	}

	// Best-effort, after commit: our side is already consistent.
	if s.EB != nil {
		for _, id := range staleSessions {
			if err := s.EB.DeleteSession(id); err != nil {
				log.Println("Error revoking replaced Enable Banking session:", err)
			}
		}
	}
	return connID, nil
}

// currencyFromBalances is the currency of an account its bank didn't name:
// its balances', else the user's primary one.
func (s *Service) currencyFromBalances(userID uuid.UUID, accountUID string) string {
	if s.EB != nil {
		balances, _, err := s.EB.GetAccountBalances(accountUID)
		if err != nil {
			log.Println("Error fetching balances for an account's currency:", err)
		}
		for _, b := range balances {
			if b.BalanceAmount.Currency != "" {
				return b.BalanceAmount.Currency
			}
		}
	}
	var code string
	if err := s.DB.QueryRow(`SELECT primary_currency FROM users WHERE id=$1`, userID).Scan(&code); err != nil {
		log.Println("Error loading the user's currency:", err)
	}
	return code
}

func attachAccount(tx *sql.Tx, userID, connID uuid.UUID, acc SessionAccount, info []byte, now time.Time) error {
	iban := accountIBAN(acc.AccountID)
	hash := sql.NullString{String: acc.IdentificationHash, Valid: acc.IdentificationHash != ""}
	if err := fx.RegisterCurrencies(context.Background(), tx, acc.Currency); err != nil {
		return err
	}
	if hash.Valid {
		// last_synced_at resets: the new session hasn't been synced, and the
		// account keeps its id, so the re-fetched window de-duplicates.
		res, err := tx.Exec(
			`UPDATE accounts
			 SET connection_id=$1, account_uid=$2, iban=$3, name=$4, currency=$5, info=$6, last_synced_at=NULL
			 WHERE user_id=$7 AND identification_hash=$8`,
			connID, acc.UID, iban, acc.Name, acc.Currency, info, userID, hash,
		)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n > 0 {
			return nil
		}
	}
	if iban != "" {
		// Without a hash, a disconnected account comes back by its IBAN.
		res, err := tx.Exec(
			`UPDATE accounts
			 SET connection_id=$1, account_uid=$2, name=$3, info=$4, identification_hash=COALESCE(identification_hash, $5), last_synced_at=NULL
			 WHERE id = (SELECT id FROM accounts WHERE user_id=$6 AND connection_id IS NULL AND iban=$7
			             AND currency=$8 LIMIT 1)`,
			connID, acc.UID, acc.Name, info, hash, userID, iban, acc.Currency,
		)
		if err != nil {
			return err
		}
		if n, _ := res.RowsAffected(); n > 0 {
			return nil
		}
	}
	color, err := palette.Accounts.Next(tx, userID)
	if err != nil {
		return err
	}
	_, err = tx.Exec(
		`INSERT INTO accounts (kind, id, connection_id, user_id, account_uid, identification_hash, iban, name, currency, info, color, created_at)
		 VALUES ('bank', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
		uuid.New(), connID, userID, acc.UID, hash, iban, acc.Name, acc.Currency, info, color, now,
	)
	return err
}

func accountIBAN(accountID any) string {
	if sv, ok := accountID.(string); ok {
		return sv
	}
	if m, ok := accountID.(map[string]any); ok {
		if v, ok := m["iban"].(string); ok {
			return v
		}
	}
	return ""
}

// removeEmptyConnections deletes the user's other connections that no
// longer hold any account, returning their sessions to revoke. A renewal
// empties the old connection into keep, so its custom name moves along.
func removeEmptyConnections(tx *sql.Tx, userID, keep uuid.UUID) ([]string, error) {
	rows, err := tx.Query(
		`WITH gone AS (
		   DELETE FROM bank_connections bc
		   WHERE bc.user_id=$1 AND bc.id<>$2
		     AND NOT EXISTS (SELECT 1 FROM accounts ba WHERE ba.connection_id = bc.id)
		   RETURNING bc.session_id, bc.custom_name
		 ), named AS (
		   UPDATE bank_connections SET custom_name = (SELECT custom_name FROM gone WHERE custom_name IS NOT NULL LIMIT 1)
		   WHERE id=$2 AND custom_name IS NULL AND EXISTS (SELECT 1 FROM gone WHERE custom_name IS NOT NULL)
		 )
		 SELECT session_id FROM gone`,
		userID, keep,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var sessions []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		sessions = append(sessions, id)
	}
	return sessions, rows.Err()
}
