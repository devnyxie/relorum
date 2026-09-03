package main

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// consentDays is how long we ask the bank to keep the connection alive
// before the person has to re-consent. Enable Banking / the ASPSP may cap
// this lower (PSD2 typically maxes out around 90 days) - they just return
// a validated shorter value in that case, no special handling needed here.
const consentDays = 90

// recentTransactionsDays bounds how far back a *first* sync looks (an
// account with no last_synced_at yet). Later syncs use last_synced_at
// instead - see syncBank - so this only matters once per account.
const recentTransactionsDays = 90

// syncOverlapDays re-covers a few days before an account's last successful
// sync, in case a transaction was still pending/not yet booked at that
// point and would otherwise be missed by starting exactly at
// last_synced_at. bank_transactions' unique(account_id, external_id)
// constraint makes re-fetching the same transaction a harmless no-op.
const syncOverlapDays = 3

func frontendURL() string {
	if u := os.Getenv("FRONTEND_URL"); u != "" {
		return u
	}
	return "http://localhost:3000"
}

func apiPublicURL() string {
	if u := os.Getenv("API_PUBLIC_URL"); u != "" {
		return u
	}
	return "http://localhost:8090"
}

// GET /bank/aspsps?country=AT
// Passthrough to Enable Banking so the frontend can look up the exact
// ASPSP `name` for the person's bank/country (Erste Group uses a different
// local brand name per market) instead of us hardcoding a guess.
func (a *App) listBankASPSPs(c *echo.Context) error {
	if a.EB == nil {
		return c.JSON(503, "bank sync is not configured")
	}
	country := c.QueryParam("country")
	aspsps, err := a.EB.ListASPSPs(country)
	if err != nil {
		log.Println("Error listing ASPSPs:", err)
		return c.JSON(502, "failed to reach Enable Banking")
	}
	if aspsps == nil {
		aspsps = []ASPSP{}
	}
	return c.JSON(200, aspsps)
}

type connectBankRequest struct {
	ASPSPName    string `json:"aspsp_name"`
	ASPSPCountry string `json:"aspsp_country"`
}

// POST /bank/connect
// Starts a consent flow and returns the URL to send the browser to so the
// person can log into their bank and approve access. Wrapped in requireAuth
// (see main.go) - the user id comes from the session, not the request.
func (a *App) connectBank(c *echo.Context) error {
	if a.EB == nil {
		return c.JSON(503, "bank sync is not configured")
	}
	userID := userIDFromContext(c)

	var req connectBankRequest
	body := c.Request().Body
	defer body.Close()
	if err := json.NewDecoder(body).Decode(&req); err != nil {
		return c.JSON(400, "invalid JSON body")
	}
	if req.ASPSPName == "" || req.ASPSPCountry == "" {
		return c.JSON(400, "aspsp_name and aspsp_country are required")
	}

	state, err := uuid.NewRandom()
	if err != nil {
		return c.JSON(500, "failed to generate state")
	}

	_, err = a.DB.Exec(
		"INSERT INTO bank_auth_requests (state, user_id, aspsp_name, aspsp_country, created_at) VALUES ($1, $2, $3, $4, $5)",
		state, userID, req.ASPSPName, req.ASPSPCountry, time.Now().UTC(),
	)
	if err != nil {
		log.Println("Error creating bank auth request:", err)
		return c.JSON(500, "internal server error")
	}

	redirectURL := apiPublicURL() + "/bank/callback"
	validUntil := time.Now().AddDate(0, 0, consentDays)
	authURL, err := a.EB.StartAuth(req.ASPSPName, req.ASPSPCountry, redirectURL, state.String(), validUntil)
	if err != nil {
		log.Println("Error starting Enable Banking auth:", err)
		return c.JSON(502, "failed to start bank authorization")
	}

	return c.JSON(200, map[string]string{"url": authURL})
}

// GET /bank/callback
// Enable Banking redirects the person's browser here after they approve
// (or deny) access at their bank.
func (a *App) bankCallback(c *echo.Context) error {
	if a.EB == nil {
		return c.JSON(503, "bank sync is not configured")
	}

	if errParam := c.QueryParam("error"); errParam != "" {
		return c.Redirect(http.StatusFound, frontendURL()+"/settings?bank=denied")
	}

	code := c.QueryParam("code")
	stateStr := c.QueryParam("state")
	state, err := uuid.Parse(stateStr)
	if code == "" || err != nil {
		return c.Redirect(http.StatusFound, frontendURL()+"/settings?bank=error")
	}

	var userID uuid.UUID
	var aspspName, aspspCountry string
	err = a.DB.QueryRow(
		"SELECT user_id, aspsp_name, aspsp_country FROM bank_auth_requests WHERE state=$1",
		state,
	).Scan(&userID, &aspspName, &aspspCountry)
	if err != nil {
		log.Println("Error looking up bank auth request:", err)
		return c.Redirect(http.StatusFound, frontendURL()+"/settings?bank=error")
	}

	session, rawSession, err := a.EB.CreateSession(code)
	// Saved even on error/decode failure - that's exactly when seeing the
	// real raw response matters most (see server/debug.go).
	a.saveDebugResponse("session", rawSession)
	if err != nil {
		log.Println("Error creating Enable Banking session:", err)
		return c.Redirect(http.StatusFound, frontendURL()+"/settings?bank=error")
	}

	connID, err := uuid.NewRandom()
	if err != nil {
		return c.Redirect(http.StatusFound, frontendURL()+"/settings?bank=error")
	}
	validUntil := time.Now().AddDate(0, 0, consentDays)
	_, err = a.DB.Exec(
		"INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, status, valid_until, created_at) VALUES ($1, $2, $3, $4, $5, 'active', $6, $7)",
		connID, userID, aspspName, aspspCountry, session.SessionID, validUntil, time.Now().UTC(),
	)
	if err != nil {
		log.Println("Error saving bank connection:", err)
		return c.Redirect(http.StatusFound, frontendURL()+"/settings?bank=error")
	}

	// Enable Banking only ever sends an account's full details (product,
	// postal address, cash_account_type, identification hashes, ...) here,
	// inline in this one-time session response - there's no endpoint to
	// re-fetch them later (see 00019_bank_account_info.sql), so the raw
	// per-account object is captured now for exportEnableBanking to use.
	var rawSessionAccounts struct {
		Accounts []json.RawMessage `json:"accounts"`
	}
	_ = json.Unmarshal(rawSession, &rawSessionAccounts)

	for i, acc := range session.Accounts {
		accID, err := uuid.NewRandom()
		if err != nil {
			continue
		}
		iban := ""
		if s, ok := acc.AccountID.(string); ok {
			iban = s
		} else if m, ok := acc.AccountID.(map[string]any); ok {
			if v, ok := m["iban"].(string); ok {
				iban = v
			}
		}
		var info []byte
		if i < len(rawSessionAccounts.Accounts) {
			info = []byte(rawSessionAccounts.Accounts[i])
		}
		_, err = a.DB.Exec(
			"INSERT INTO bank_accounts (id, connection_id, account_uid, iban, name, currency, info, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (account_uid) DO NOTHING",
			accID, connID, acc.UID, iban, acc.Name, acc.Currency, info, time.Now().UTC(),
		)
		if err != nil {
			log.Println("Error saving bank account:", err)
		}
	}

	_, _ = a.DB.Exec("DELETE FROM bank_auth_requests WHERE state=$1", state)

	// Best-guess default: a connected account's own currency is a stronger
	// signal than the USD the users table defaults new rows to (see
	// server/db/migrations/00009_user_currency.sql) - only applied while
	// still on that default, so it never clobbers an explicit choice made
	// later in Settings -> Profile.
	if len(session.Accounts) > 0 && allowedCurrencies[session.Accounts[0].Currency] {
		if _, err := a.DB.Exec(
			"UPDATE users SET currency=$1 WHERE id=$2 AND currency='USD'",
			session.Accounts[0].Currency, userID,
		); err != nil {
			log.Println("Error defaulting user currency from bank account:", err)
		}
	}

	// Same "only while still unset" guard as currency above - aspspCountry
	// (the bank market connected to, e.g. "AT") is a real, already-verified
	// signal for where the user actually is, unlike currency, country has
	// no default at all until this fires or Settings sets one explicitly
	// (see 00025_user_country.sql), so the guard is "IS NULL" rather than
	// "= a specific default value".
	if allowedCountries[aspspCountry] {
		if _, err := a.DB.Exec(
			"UPDATE users SET country=$1 WHERE id=$2 AND country IS NULL",
			aspspCountry, userID,
		); err != nil {
			log.Println("Error defaulting user country from bank account:", err)
		}
	}

	return c.Redirect(http.StatusFound, frontendURL()+"/settings?bank=connected")
}

type bankAccountStatus struct {
	ID       uuid.UUID `json:"id"`
	IBAN     string    `json:"iban"`
	Name     string    `json:"name"`
	Currency string    `json:"currency"`
}

type bankConnectionStatus struct {
	ID           uuid.UUID           `json:"id"`
	ASPSPName    string              `json:"aspsp_name"`
	ASPSPCountry string              `json:"aspsp_country"`
	Status       string              `json:"status"`
	ValidUntil   *time.Time          `json:"valid_until"`
	Accounts     []bankAccountStatus `json:"accounts"`
}

// GET /bank/status - wrapped in requireAuth (see main.go)
func (a *App) getBankStatus(c *echo.Context) error {
	userID := userIDFromContext(c)

	rows, err := a.DB.Query(
		"SELECT id, aspsp_name, aspsp_country, status, valid_until FROM bank_connections WHERE user_id=$1 AND status='active' ORDER BY created_at DESC",
		userID,
	)
	if err != nil {
		log.Println("Error querying bank connections:", err)
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()

	connections := []bankConnectionStatus{}
	for rows.Next() {
		conn := bankConnectionStatus{Accounts: []bankAccountStatus{}}
		if err := rows.Scan(&conn.ID, &conn.ASPSPName, &conn.ASPSPCountry, &conn.Status, &conn.ValidUntil); err != nil {
			log.Println("Error scanning bank connection:", err)
			continue
		}
		connections = append(connections, conn)
	}

	for i := range connections {
		accRows, err := a.DB.Query(
			"SELECT id, COALESCE(iban, ''), COALESCE(name, ''), COALESCE(currency, '') FROM bank_accounts WHERE connection_id=$1",
			connections[i].ID,
		)
		if err != nil {
			log.Println("Error querying bank accounts:", err)
			continue
		}
		for accRows.Next() {
			var acc bankAccountStatus
			if err := accRows.Scan(&acc.ID, &acc.IBAN, &acc.Name, &acc.Currency); err != nil {
				continue
			}
			connections[i].Accounts = append(connections[i].Accounts, acc)
		}
		accRows.Close()
	}

	return c.JSON(200, map[string]any{"connections": connections})
}

// transactionExternalID returns a stable id for de-duplication: Enable
// Banking's entry_reference when the ASPSP provides one, otherwise a hash
// of the fields that make a transaction unique in practice.
func transactionExternalID(t Transaction) string {
	if t.EntryReference != "" {
		return t.EntryReference
	}
	counterparty := ""
	if t.Creditor != nil {
		counterparty = t.Creditor.Name
	} else if t.Debtor != nil {
		counterparty = t.Debtor.Name
	}
	h := sha256.Sum256([]byte(strings.Join([]string{
		t.BookingDate,
		t.TransactionAmount.Amount,
		t.TransactionAmount.Currency,
		t.CreditDebitIndicator,
		counterparty,
		strings.Join(t.RemittanceInformation, " "),
	}, "|")))
	return hex.EncodeToString(h[:])
}

// POST /bank/sync - wrapped in requireAuth (see main.go)
// Fetches recent transactions for every account under the person's active
// bank connection(s) and stores new ones.
func (a *App) syncBank(c *echo.Context) error {
	if a.EB == nil {
		return c.JSON(503, "bank sync is not configured")
	}

	userID := userIDFromContext(c)

	rows, err := a.DB.Query(
		`SELECT ba.id, ba.account_uid, ba.last_synced_at FROM bank_accounts ba
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND bc.status = 'active'`,
		userID,
	)
	if err != nil {
		log.Println("Error querying bank accounts to sync:", err)
		return c.JSON(500, "internal server error")
	}
	type acctRef struct {
		id           uuid.UUID
		uid          string
		lastSyncedAt sql.NullTime
	}
	var accounts []acctRef
	for rows.Next() {
		var ref acctRef
		if err := rows.Scan(&ref.id, &ref.uid, &ref.lastSyncedAt); err != nil {
			continue
		}
		accounts = append(accounts, ref)
	}
	rows.Close()

	if len(accounts) == 0 {
		return c.JSON(404, "no connected bank accounts for this user")
	}

	fullWindowStart := time.Now().AddDate(0, 0, -recentTransactionsDays)
	newCount := 0
	// Every page across every account, raw - not just the first page of
	// the first account. A single page only covers a couple weeks for an
	// active account; the debug download is meant to show everything the
	// full recentTransactionsDays sync actually pulled.
	var debugPages []json.RawMessage

	// Loaded once for the whole sync, not per transaction - see
	// server/categorize.go.
	patterns := loadMerchantPatterns()

	rateLimited := false
	anyFailed := false
	for _, acc := range accounts {
		// First sync (no last_synced_at) covers the full window; later
		// syncs only fetch what's new since then (plus a small overlap),
		// never further back than the full window - this is what keeps
		// routine syncs cheap instead of re-fetching everything every time.
		windowStart := fullWindowStart
		if acc.lastSyncedAt.Valid {
			if overlapStart := acc.lastSyncedAt.Time.AddDate(0, 0, -syncOverlapDays); overlapStart.After(windowStart) {
				windowStart = overlapStart
			}
		}
		dateFrom := windowStart.Format("2006-01-02")

		accountFailed := false
		continuationKey := ""
		for page := 0; page < 20; page++ {
			txs, next, raw, err := a.EB.GetTransactionsPage(acc.uid, dateFrom, continuationKey)
			if len(raw) > 0 {
				// Saved even on error/decode failure - that's exactly when
				// seeing the real raw response matters most.
				debugPages = append(debugPages, json.RawMessage(raw))
			}
			if err != nil {
				log.Println("Error fetching transactions:", err)
				accountFailed = true
				anyFailed = true
				if errors.Is(err, ErrASPSPRateLimited) {
					rateLimited = true
				}
				break
			}
			for _, t := range txs {
				// Confirmed against a real Erste Bank Polska response:
				// transaction_amount.amount is always a positive string,
				// sign conveyed only by credit_debit_indicator - so storing
				// it as-is and deriving the sign from credit_debit alone
				// (as the settings UI does) is correct, not a guess.
				// The account holder is the creditor on an incoming payment
				// (CRDT) and the debtor on an outgoing one (DBIT) - showing
				// "their own name" back at them isn't useful, so pick
				// whichever side is the *other* party.
				counterparty := ""
				if t.CreditDebitIndicator == "CRDT" {
					if t.Debtor != nil {
						counterparty = t.Debtor.Name
					} else if t.Creditor != nil {
						counterparty = t.Creditor.Name
					}
				} else {
					if t.Creditor != nil {
						counterparty = t.Creditor.Name
					} else if t.Debtor != nil {
						counterparty = t.Debtor.Name
					}
				}
				amount, err := strconv.ParseFloat(t.TransactionAmount.Amount, 64)
				if err != nil {
					continue
				}
				txID, err := uuid.NewRandom()
				if err != nil {
					continue
				}

				var debtorIBAN, creditorIBAN *string
				if t.DebtorAccount != nil && t.DebtorAccount.IBAN != "" {
					debtorIBAN = &t.DebtorAccount.IBAN
				}
				if t.CreditorAccount != nil && t.CreditorAccount.IBAN != "" {
					creditorIBAN = &t.CreditorAccount.IBAN
				}
				var balanceAmount *float64
				var balanceCurrency *string
				if t.BalanceAfterTransaction != nil {
					if v, err := strconv.ParseFloat(t.BalanceAfterTransaction.Amount, 64); err == nil {
						balanceAmount = &v
						balanceCurrency = &t.BalanceAfterTransaction.Currency
					}
				}

				description := strings.Join(t.RemittanceInformation, " ")
				category, cleanName := categorize(patterns, counterparty, description, t.CreditDebitIndicator)

				res, err := a.DB.Exec(
					`INSERT INTO bank_transactions
					 (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, description, created_at,
					  status, transaction_id, balance_after_amount, balance_after_currency, debtor_iban, creditor_iban,
					  category, clean_merchant_name, merchant_category_code)
					 VALUES ($1, $2, $3, NULLIF($4, '')::date, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, NULLIF($19, ''))
					 ON CONFLICT (account_id, external_id) DO UPDATE SET
					   status = EXCLUDED.status,
					   transaction_id = EXCLUDED.transaction_id,
					   balance_after_amount = EXCLUDED.balance_after_amount,
					   balance_after_currency = EXCLUDED.balance_after_currency,
					   debtor_iban = EXCLUDED.debtor_iban,
					   creditor_iban = EXCLUDED.creditor_iban,
					   counterparty_name = EXCLUDED.counterparty_name,
					   category = CASE WHEN bank_transactions.category_manual THEN bank_transactions.category ELSE EXCLUDED.category END,
					   clean_merchant_name = CASE WHEN bank_transactions.clean_merchant_name_manual THEN bank_transactions.clean_merchant_name ELSE EXCLUDED.clean_merchant_name END,
					   merchant_category_code = EXCLUDED.merchant_category_code,
					   booking_date = COALESCE(EXCLUDED.booking_date, bank_transactions.booking_date)`,
					txID, acc.id, transactionExternalID(t), t.BookingDate, amount,
					t.TransactionAmount.Currency, t.CreditDebitIndicator, counterparty,
					description, time.Now().UTC(),
					t.Status, t.TransactionID, balanceAmount, balanceCurrency, debtorIBAN, creditorIBAN,
					category, cleanName, t.MerchantCategoryCode,
				)
				if err != nil {
					log.Println("Error saving transaction:", err)
					continue
				}
				if n, _ := res.RowsAffected(); n > 0 {
					newCount++
				}
			}
			if next == "" {
				break
			}
			continuationKey = next
		}

		if !accountFailed {
			// Only advance the watermark on a clean fetch - if this
			// account errored (e.g. rate limited) partway through, the
			// next sync should retry from the same starting point rather
			// than silently skipping whatever wasn't fetched.
			if _, err := a.DB.Exec("UPDATE bank_accounts SET last_synced_at=$1 WHERE id=$2", time.Now().UTC(), acc.id); err != nil {
				log.Println("Error updating last_synced_at:", err)
			}
		}
	}

	if combined, err := json.Marshal(map[string]any{"pages": debugPages}); err == nil {
		a.saveDebugResponse("transactions", combined)
	}

	// Reporting 200 here regardless of accountFailed used to tell the user
	// a sync "succeeded" (0 new transactions) even when it silently didn't
	// run at all - surface the failure instead so the UI can tell a real
	// rate limit apart from "nothing changed since last time".
	if rateLimited {
		return c.JSON(429, map[string]string{
			"error":   "aspsp_rate_limited",
			"message": "Your bank limits how often account data can be requested (a PSD2 rule, not something this app controls) - try syncing again later, ideally tomorrow.",
		})
	}
	if anyFailed {
		return c.JSON(502, map[string]string{"error": "sync_failed", "message": "Couldn't reach your bank - try again shortly."})
	}

	return c.JSON(200, map[string]int{"new_transactions": newCount})
}

type bankTransaction struct {
	ID                   uuid.UUID `json:"id"`
	AccountName          string    `json:"account_name"`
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

// GET /bank/transactions - wrapped in requireAuth (see main.go)
func (a *App) getBankTransactions(c *echo.Context) error {
	userID := userIDFromContext(c)

	// No row-count LIMIT here - recentTransactionsDays (a sync-time date
	// bound, not a read-time one) already keeps this from growing
	// unbounded. An earlier LIMIT 200 silently truncated the visible
	// window to well under the 90 days actually synced for an active
	// account - showing everything that was actually fetched matters more
	// here than guarding against a row count that isn't actually unbounded.
	rows, err := a.DB.Query(
		`SELECT t.id, COALESCE(ba.name, ''), t.booking_date, t.amount, t.currency,
		        t.credit_debit, COALESCE(t.counterparty_name, ''), COALESCE(t.description, ''),
		        t.status, t.transaction_id, t.balance_after_amount, t.balance_after_currency,
		        t.debtor_iban, t.creditor_iban
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1
		 ORDER BY t.booking_date DESC NULLS LAST, t.created_at DESC`,
		userID,
	)
	if err != nil {
		log.Println("Error querying transactions:", err)
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()

	transactions := []bankTransaction{}
	for rows.Next() {
		var tx bankTransaction
		var bookingDate sql.NullTime
		var status, transactionID, balanceAmount, balanceCurrency, debtorIBAN, creditorIBAN sql.NullString
		if err := rows.Scan(
			&tx.ID, &tx.AccountName, &bookingDate, &tx.Amount, &tx.Currency, &tx.CreditDebit, &tx.Counterparty, &tx.Description,
			&status, &transactionID, &balanceAmount, &balanceCurrency, &debtorIBAN, &creditorIBAN,
		); err != nil {
			log.Println("Error scanning transaction:", err)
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

	return c.JSON(200, transactions)
}

// DELETE /bank/connections/:id - wrapped in requireAuth (see main.go)
// "Sign out" of a bank connection: revokes the consent with Enable Banking
// and deletes the local bank_connections row, which cascades to
// bank_accounts and bank_transactions (see the ON DELETE CASCADE
// constraints in 00002_bank_sync.sql) - so this is also how synced
// transaction data gets cleared, not a separate step.
func (a *App) disconnectBank(c *echo.Context) error {
	userID := userIDFromContext(c)
	connID := c.Param("id")

	var sessionID string
	err := a.DB.QueryRow(
		"SELECT session_id FROM bank_connections WHERE id=$1 AND user_id=$2",
		connID, userID,
	).Scan(&sessionID)
	if err == sql.ErrNoRows {
		return c.JSON(404, "connection not found")
	}
	if err != nil {
		log.Println("Error looking up bank connection:", err)
		return c.JSON(500, "internal server error")
	}

	// Best-effort: revoke the consent with Enable Banking, but don't let a
	// failure there (already expired, transient error, ...) block clearing
	// our own local copy of the data, which is the part fully in our
	// control.
	if a.EB != nil {
		if err := a.EB.DeleteSession(sessionID); err != nil {
			log.Println("Error revoking Enable Banking session:", err)
		}
	}

	if _, err := a.DB.Exec(
		"DELETE FROM bank_connections WHERE id=$1 AND user_id=$2", connID, userID,
	); err != nil {
		log.Println("Error deleting bank connection:", err)
		return c.JSON(500, "internal server error")
	}

	return c.JSON(200, map[string]string{"status": "disconnected"})
}
