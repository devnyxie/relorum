package bank

import (
	"database/sql"
	"encoding/json"
	"log"
	"time"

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

	tx, err := s.DB.Begin()
	if err != nil {
		return uuid.Nil, err
	}
	defer tx.Rollback()

	connID := uuid.New()
	now := time.Now().UTC()
	if _, err := tx.Exec(
		`INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, status, valid_until, created_at)
		 VALUES ($1, $2, $3, $4, $5, 'active', $6, $7)`,
		connID, userID, aspspName, aspspCountry, session.SessionID, now.AddDate(0, 0, consentDays), now,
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

func attachAccount(tx *sql.Tx, userID, connID uuid.UUID, acc SessionAccount, info []byte, now time.Time) error {
	iban := accountIBAN(acc.AccountID)
	hash := sql.NullString{String: acc.IdentificationHash, Valid: acc.IdentificationHash != ""}
	if hash.Valid {
		// last_synced_at resets: the new session hasn't been synced, and the
		// account keeps its id, so the re-fetched window de-duplicates.
		res, err := tx.Exec(
			`UPDATE bank_accounts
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
	_, err := tx.Exec(
		`INSERT INTO bank_accounts (id, connection_id, user_id, account_uid, identification_hash, iban, name, currency, info, created_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
		uuid.New(), connID, userID, acc.UID, hash, iban, acc.Name, acc.Currency, info, now,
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
// longer hold any account, returning their sessions to revoke.
func removeEmptyConnections(tx *sql.Tx, userID, keep uuid.UUID) ([]string, error) {
	rows, err := tx.Query(
		`DELETE FROM bank_connections bc
		 WHERE bc.user_id=$1 AND bc.id<>$2
		   AND NOT EXISTS (SELECT 1 FROM bank_accounts ba WHERE ba.connection_id = bc.id)
		 RETURNING bc.session_id`,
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
