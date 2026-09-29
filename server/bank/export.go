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

// exportAccount reuses Transaction/AccountBalance (enablebanking.go) rather
// than a parallel field set, so this export is - by construction - the same
// wire shape GetTransactionsPage/GetAccountBalances decode from a live call.
// A hand-rolled export schema previously drifted from that shape (flat
// amount/currency instead of nested transaction_amount/balance_amount,
// credit_debit instead of credit_debit_indicator, no balance name) and Enable
// Banking's own schema validation rejected the result.
type exportAccount struct {
	Info         json.RawMessage  `json:"info"`
	LastSyncedAt *string          `json:"last_synced_at"`
	Transactions []Transaction    `json:"transactions"`
	Balances     []AccountBalance `json:"balances"`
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

		transactions := []Transaction{}
		txRows, err := s.DB.Query(
			`SELECT external_id, booking_date, amount, currency, credit_debit, COALESCE(counterparty_name, ''), COALESCE(description, ''),
			        COALESCE(status, ''), COALESCE(transaction_id, ''), balance_after_amount, balance_after_currency, debtor_iban, creditor_iban,
			        COALESCE(merchant_category_code, '')
			 FROM bank_transactions WHERE account_id = $1
			 ORDER BY booking_date DESC NULLS LAST, COALESCE(day_seq, 0) DESC, id DESC`,
			acct.id,
		)
		if err != nil {
			log.Println("Error querying transactions to export:", err)
			return c.JSON(500, "internal server error")
		}
		for txRows.Next() {
			var tx Transaction
			var externalID, amount, currency, creditDebit, counterparty, description string
			var bookingDate sql.NullTime
			var balanceAmount, balanceCurrency, debtorIBAN, creditorIBAN sql.NullString
			if err := txRows.Scan(
				&externalID, &bookingDate, &amount, &currency, &creditDebit, &counterparty, &description,
				&tx.Status, &tx.TransactionID, &balanceAmount, &balanceCurrency, &debtorIBAN, &creditorIBAN,
				&tx.MerchantCategoryCode,
			); err != nil {
				log.Println("Error scanning transaction to export:", err)
				continue
			}
			// external_id is Enable Banking's entry_reference only when the
			// ASPSP provided one; otherwise it's a de-dup hash computed at
			// import time (see transactionExternalID) and not the real
			// entry_reference, which this app never separately persists.
			tx.EntryReference = externalID
			tx.TransactionAmount = TransactionAmount{Currency: currency, Amount: amount}
			tx.CreditDebitIndicator = creditDebit
			if bookingDate.Valid {
				tx.BookingDate = bookingDate.Time.Format("2006-01-02")
			}
			if balanceAmount.Valid && balanceCurrency.Valid {
				tx.BalanceAfterTransaction = &TransactionAmount{Currency: balanceCurrency.String, Amount: balanceAmount.String}
			}
			// Debtor/creditor are always non-nil objects in Enable Banking's
			// own responses, even for the side this app doesn't track - the
			// account holder's own name was never captured, only which side
			// was the counterparty (same asymmetry ImportTransactions
			// resolves in reverse), so that side is left as a zero-value
			// TransactionParty{} rather than omitted.
			if creditDebit == "CRDT" {
				tx.Debtor = TransactionParty{Name: counterparty}
			} else {
				tx.Creditor = TransactionParty{Name: counterparty}
			}
			if debtorIBAN.Valid {
				tx.DebtorAccount = &TransactionAccountRef{IBAN: debtorIBAN.String}
			}
			if creditorIBAN.Valid {
				tx.CreditorAccount = &TransactionAccountRef{IBAN: creditorIBAN.String}
			}
			if description != "" {
				tx.RemittanceInformation = []string{description}
			}
			transactions = append(transactions, tx)
		}
		txRows.Close()

		balances := []AccountBalance{}
		balRows, err := s.DB.Query(
			`SELECT balance_type, name, amount, currency, reference_date
			 FROM bank_account_balances WHERE account_id = $1
			 ORDER BY balance_type`,
			acct.id,
		)
		if err != nil {
			log.Println("Error querying balances to export:", err)
			return c.JSON(500, "internal server error")
		}
		for balRows.Next() {
			var bal AccountBalance
			var amount, currency string
			var referenceDate sql.NullTime
			if err := balRows.Scan(&bal.BalanceType, &bal.Name, &amount, &currency, &referenceDate); err != nil {
				log.Println("Error scanning balance to export:", err)
				continue
			}
			if bal.Name == nil {
				// Synced before bank_account_balances.name existed - Enable
				// Banking's schema requires a real string here, so fall
				// back to the standard Berlin Group label for the code
				// rather than leaving it null (see BalanceTypeName).
				name := BalanceTypeName(bal.BalanceType)
				bal.Name = &name
			}
			bal.BalanceAmount = TransactionAmount{Currency: currency, Amount: amount}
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
