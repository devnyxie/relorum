package bank

import (
	"database/sql"
	"encoding/json"
	"log"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

type exportTransaction struct {
	ID                   uuid.UUID `json:"id"`
	BookingDate          *string   `json:"booking_date"`
	Amount               string    `json:"amount"`
	Currency             string    `json:"currency"`
	CreditDebit          string    `json:"credit_debit"`
	Counterparty         string    `json:"counterparty_name"`
	Description          string    `json:"description"`
	Status               *string   `json:"status"`
	TransactionID        *string   `json:"transaction_id"`
	BalanceAfterAmount   *string   `json:"balance_after_amount"`
	BalanceAfterCurrency *string   `json:"balance_after_currency"`
	DebtorIBAN           *string   `json:"debtor_iban"`
	CreditorIBAN         *string   `json:"creditor_iban"`
}

type exportBalance struct {
	BalanceType   string  `json:"balance_type"`
	Amount        string  `json:"amount"`
	Currency      string  `json:"currency"`
	ReferenceDate *string `json:"reference_date"`
}

type exportAccount struct {
	Info         json.RawMessage     `json:"info"`
	LastSyncedAt *string             `json:"last_synced_at"`
	Transactions []exportTransaction `json:"transactions"`
	Balances     []exportBalance     `json:"balances"`
}

// ExportEnableBanking - GET /admin/debug/export - wrapped in
// requireAuth(requireAdmin(...)). Bundles each of the caller's connected
// accounts' info + full transaction history + current balances into one
// file, entirely from this app's own database - it reflects each
// account's own last_synced_at, not a live Enable Banking snapshot (see
// SyncBank, which is what actually keeps this data current).
func (s *Service) ExportEnableBanking(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)

	rows, err := s.DB.Query(
		`SELECT ba.id, ba.info, ba.last_synced_at FROM bank_accounts ba
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND bc.status = 'active'`,
		userID,
	)
	if err != nil {
		log.Println("Error querying bank accounts to export:", err)
		return c.JSON(500, "internal server error")
	}
	type acctInfo struct {
		id           uuid.UUID
		info         []byte
		lastSyncedAt sql.NullTime
	}
	var accts []acctInfo
	for rows.Next() {
		var row acctInfo
		if err := rows.Scan(&row.id, &row.info, &row.lastSyncedAt); err != nil {
			continue
		}
		accts = append(accts, row)
	}
	rows.Close()

	if len(accts) == 0 {
		return c.JSON(404, "no connected bank accounts for this user")
	}

	accounts := []exportAccount{}

	for _, acct := range accts {
		info := acct.info
		if info == nil {
			// Only possible for accounts connected before this was
			// captured - Enable Banking can't hand it back after the fact.
			info = []byte("null")
		}

		var lastSyncedAt *string
		if acct.lastSyncedAt.Valid {
			s := acct.lastSyncedAt.Time.UTC().Format(time.RFC3339)
			lastSyncedAt = &s
		}

		transactions := []exportTransaction{}
		txRows, err := s.DB.Query(
			`SELECT id, booking_date, amount, currency, credit_debit, COALESCE(counterparty_name, ''), COALESCE(description, ''),
			        status, transaction_id, balance_after_amount, balance_after_currency, debtor_iban, creditor_iban
			 FROM bank_transactions WHERE account_id = $1
			 ORDER BY booking_date DESC NULLS LAST, created_at DESC`,
			acct.id,
		)
		if err != nil {
			log.Println("Error querying transactions to export:", err)
			return c.JSON(500, "internal server error")
		}
		for txRows.Next() {
			var tx exportTransaction
			var bookingDate sql.NullTime
			var status, transactionID, balanceAmount, balanceCurrency, debtorIBAN, creditorIBAN sql.NullString
			if err := txRows.Scan(
				&tx.ID, &bookingDate, &tx.Amount, &tx.Currency, &tx.CreditDebit, &tx.Counterparty, &tx.Description,
				&status, &transactionID, &balanceAmount, &balanceCurrency, &debtorIBAN, &creditorIBAN,
			); err != nil {
				log.Println("Error scanning transaction to export:", err)
				continue
			}
			if bookingDate.Valid {
				s := bookingDate.Time.Format("2006-01-02")
				tx.BookingDate = &s
			}
			if status.Valid {
				tx.Status = &status.String
			}
			if transactionID.Valid {
				tx.TransactionID = &transactionID.String
			}
			if balanceAmount.Valid {
				tx.BalanceAfterAmount = &balanceAmount.String
			}
			if balanceCurrency.Valid {
				tx.BalanceAfterCurrency = &balanceCurrency.String
			}
			if debtorIBAN.Valid {
				tx.DebtorIBAN = &debtorIBAN.String
			}
			if creditorIBAN.Valid {
				tx.CreditorIBAN = &creditorIBAN.String
			}
			transactions = append(transactions, tx)
		}
		txRows.Close()

		balances := []exportBalance{}
		balRows, err := s.DB.Query(
			`SELECT balance_type, amount, currency, reference_date
			 FROM bank_account_balances WHERE account_id = $1
			 ORDER BY balance_type`,
			acct.id,
		)
		if err != nil {
			log.Println("Error querying balances to export:", err)
			return c.JSON(500, "internal server error")
		}
		for balRows.Next() {
			var bal exportBalance
			var referenceDate sql.NullTime
			if err := balRows.Scan(&bal.BalanceType, &bal.Amount, &bal.Currency, &referenceDate); err != nil {
				log.Println("Error scanning balance to export:", err)
				continue
			}
			if referenceDate.Valid {
				s := referenceDate.Time.Format("2006-01-02")
				bal.ReferenceDate = &s
			}
			balances = append(balances, bal)
		}
		balRows.Close()

		accounts = append(accounts, exportAccount{
			Info:         json.RawMessage(info),
			LastSyncedAt: lastSyncedAt,
			Transactions: transactions,
			Balances:     balances,
		})
	}

	body, err := json.Marshal(map[string]any{"accounts": accounts})
	if err != nil {
		log.Println("Error marshaling export:", err)
		return c.JSON(500, "internal server error")
	}
	c.Response().Header().Set("Content-Disposition", `attachment; filename="enable-banking-export.json"`)
	return c.Blob(200, "application/json", body)
}
