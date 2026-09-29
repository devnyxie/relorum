package bank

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

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/balance"
	"github.com/devnyxie/relorum/config"
	"github.com/devnyxie/relorum/debug"
	"github.com/devnyxie/relorum/fsq"
	"github.com/devnyxie/relorum/items"
	"github.com/devnyxie/relorum/merchants"
	"github.com/devnyxie/relorum/payments"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
	"github.com/labstack/echo/v5"
)

// Service is the bank-sync domain: Enable Banking consent flow, sync, and
// the transaction/status HTTP API.
type Service struct {
	DB        *sql.DB
	EB        *EnableBankingClient
	Merchants *merchants.Service
	FSQ       *fsq.Service
	Payments  *payments.Service
	Debug     *debug.Service
}

func NewService(db *sql.DB, eb *EnableBankingClient, merchantsSvc *merchants.Service, fsqSvc *fsq.Service, paymentsSvc *payments.Service, debugSvc *debug.Service) *Service {
	return &Service{DB: db, EB: eb, Merchants: merchantsSvc, FSQ: fsqSvc, Payments: paymentsSvc, Debug: debugSvc}
}

// consentDays is how long we ask the bank to keep the connection alive -
// PSD2 typically caps this around 90 days; the ASPSP just returns a
// shorter validated value if so.
const consentDays = 90

// RecentTransactionsDays bounds how far back a *first* sync looks. Later
// syncs use last_synced_at instead (see SyncBank).
const RecentTransactionsDays = 90

// syncOverlapDays re-covers a few days before an account's last sync, in
// case a transaction was still pending at that point - the unique
// (account_id, external_id) constraint makes re-fetching a no-op.
const syncOverlapDays = 3

// syncCooldown is the minimum time between triggered syncs, to avoid
// burning through the bank's PSD2 rate limit from repeated manual clicks.
// Bypassed for an account that's never synced (see syncCooldownStatus).
// Disabled in local dev via DISABLE_BANK_SYNC_COOLDOWN.
const syncCooldown = 24 * time.Hour

// syncCooldownStatus returns when the next sync is allowed, or nil if one
// can be triggered right now.
func syncCooldownStatus(lastTriggered sql.NullTime, hasUnsyncedAccount bool) *time.Time {
	if os.Getenv("DISABLE_BANK_SYNC_COOLDOWN") == "true" || hasUnsyncedAccount || !lastTriggered.Valid {
		return nil
	}
	next := lastTriggered.Time.Add(syncCooldown)
	if !time.Now().Before(next) {
		return nil
	}
	return &next
}

// ListBankASPSPs - GET /bank/aspsps?country=AT. Passthrough to Enable
// Banking so the frontend gets the exact ASPSP `name` per market instead
// of a hardcoded guess.
func (s *Service) ListBankASPSPs(c *echo.Context) error {
	if s.EB == nil {
		return c.JSON(503, "bank sync is not configured")
	}
	country := c.QueryParam("country")
	aspsps, err := s.EB.ListASPSPs(country)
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

// ConnectBank - POST /bank/connect. Starts a consent flow and returns the
// URL to send the browser to. Wrapped in requireAuth (see main.go).
func (s *Service) ConnectBank(c *echo.Context) error {
	if s.EB == nil {
		return c.JSON(503, "bank sync is not configured")
	}
	userID := auth.UserIDFromContext(c)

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

	_, err = s.DB.Exec(
		"INSERT INTO bank_auth_requests (state, user_id, aspsp_name, aspsp_country, created_at) VALUES ($1, $2, $3, $4, $5)",
		state, userID, req.ASPSPName, req.ASPSPCountry, time.Now().UTC(),
	)
	if err != nil {
		log.Println("Error creating bank auth request:", err)
		return c.JSON(500, "internal server error")
	}

	redirectURL := config.APIPublicURL() + "/bank/callback"
	validUntil := time.Now().AddDate(0, 0, consentDays)
	authURL, err := s.EB.StartAuth(req.ASPSPName, req.ASPSPCountry, redirectURL, state.String(), validUntil)
	if err != nil {
		log.Println("Error starting Enable Banking auth:", err)
		return c.JSON(502, "failed to start bank authorization")
	}

	return c.JSON(200, map[string]string{"url": authURL})
}

// BankCallback - GET /bank/callback
// Enable Banking redirects the person's browser here after they approve
// (or deny) access at their bank.
func (s *Service) BankCallback(c *echo.Context) error {
	if s.EB == nil {
		return c.JSON(503, "bank sync is not configured")
	}

	if errParam := c.QueryParam("error"); errParam != "" {
		return c.Redirect(http.StatusFound, config.FrontendURL()+"/settings?bank=denied")
	}

	code := c.QueryParam("code")
	stateStr := c.QueryParam("state")
	state, err := uuid.Parse(stateStr)
	if code == "" || err != nil {
		return c.Redirect(http.StatusFound, config.FrontendURL()+"/settings?bank=error")
	}

	var userID uuid.UUID
	var aspspName, aspspCountry string
	err = s.DB.QueryRow(
		"SELECT user_id, aspsp_name, aspsp_country FROM bank_auth_requests WHERE state=$1",
		state,
	).Scan(&userID, &aspspName, &aspspCountry)
	if err != nil {
		log.Println("Error looking up bank auth request:", err)
		return c.Redirect(http.StatusFound, config.FrontendURL()+"/settings?bank=error")
	}

	session, rawSession, err := s.EB.CreateSession(code)
	// Saved even on error/decode failure, when the raw response matters most.
	s.Debug.Save("session", rawSession)
	if err != nil {
		log.Println("Error creating Enable Banking session:", err)
		return c.Redirect(http.StatusFound, config.FrontendURL()+"/settings?bank=error")
	}

	connID, err := uuid.NewRandom()
	if err != nil {
		return c.Redirect(http.StatusFound, config.FrontendURL()+"/settings?bank=error")
	}
	validUntil := time.Now().AddDate(0, 0, consentDays)
	_, err = s.DB.Exec(
		"INSERT INTO bank_connections (id, user_id, aspsp_name, aspsp_country, session_id, status, valid_until, created_at) VALUES ($1, $2, $3, $4, $5, 'active', $6, $7)",
		connID, userID, aspspName, aspspCountry, session.SessionID, validUntil, time.Now().UTC(),
	)
	if err != nil {
		log.Println("Error saving bank connection:", err)
		return c.Redirect(http.StatusFound, config.FrontendURL()+"/settings?bank=error")
	}

	// Enable Banking only ever sends an account's full details inline in
	// this one-time session response, with no endpoint to re-fetch them
	// later - captured now for ExportEnableBanking to use.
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
		if sv, ok := acc.AccountID.(string); ok {
			iban = sv
		} else if m, ok := acc.AccountID.(map[string]any); ok {
			if v, ok := m["iban"].(string); ok {
				iban = v
			}
		}
		var info []byte
		if i < len(rawSessionAccounts.Accounts) {
			info = []byte(rawSessionAccounts.Accounts[i])
		}
		_, err = s.DB.Exec(
			"INSERT INTO bank_accounts (id, connection_id, account_uid, iban, name, currency, info, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (account_uid) DO NOTHING",
			accID, connID, acc.UID, iban, acc.Name, acc.Currency, info, time.Now().UTC(),
		)
		if err != nil {
			log.Println("Error saving bank account:", err)
		}
	}

	_, _ = s.DB.Exec("DELETE FROM bank_auth_requests WHERE state=$1", state)

	// Best-guess default: a connected account's currency beats the users
	// table's PLN default - only applied while still on that default, so
	// it never clobbers an explicit Settings choice.
	if len(session.Accounts) > 0 && user.AllowedCurrencies[session.Accounts[0].Currency] {
		if _, err := s.DB.Exec(
			"UPDATE users SET currency=$1 WHERE id=$2 AND currency='PLN'",
			session.Accounts[0].Currency, userID,
		); err != nil {
			log.Println("Error defaulting user currency from bank account:", err)
		}
	}

	// Same "only while still on the default" guard as currency above -
	// country is NOT NULL with a 'PL' default, so this checks "= 'PL'"
	// rather than "IS NULL".
	if user.AllowedCountries[aspspCountry] {
		if _, err := s.DB.Exec(
			"UPDATE users SET country=$1 WHERE id=$2 AND country='PL'",
			aspspCountry, userID,
		); err != nil {
			log.Println("Error defaulting user country from bank account:", err)
		}
	}

	return c.Redirect(http.StatusFound, config.FrontendURL()+"/settings?bank=connected")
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

// GetBankStatus - GET /bank/status - wrapped in requireAuth (see main.go)
func (s *Service) GetBankStatus(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)

	rows, err := s.DB.Query(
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

	hasUnsyncedAccount := false
	for i := range connections {
		accRows, err := s.DB.Query(
			"SELECT id, COALESCE(iban, ''), COALESCE(name, ''), COALESCE(currency, ''), last_synced_at FROM bank_accounts WHERE connection_id=$1",
			connections[i].ID,
		)
		if err != nil {
			log.Println("Error querying bank accounts:", err)
			continue
		}
		for accRows.Next() {
			var acc bankAccountStatus
			var lastSyncedAt sql.NullTime
			if err := accRows.Scan(&acc.ID, &acc.IBAN, &acc.Name, &acc.Currency, &lastSyncedAt); err != nil {
				continue
			}
			if !lastSyncedAt.Valid {
				hasUnsyncedAccount = true
			}
			connections[i].Accounts = append(connections[i].Accounts, acc)
		}
		accRows.Close()
	}

	var lastTriggered sql.NullTime
	if err := s.DB.QueryRow("SELECT bank_sync_last_triggered_at FROM users WHERE id=$1", userID).Scan(&lastTriggered); err != nil {
		log.Println("Error querying bank_sync_last_triggered_at:", err)
	}
	nextSyncAt := syncCooldownStatus(lastTriggered, hasUnsyncedAccount)

	sync := map[string]any{"last_sync_triggered_at": nil, "next_sync_at": nil}
	if lastTriggered.Valid {
		sync["last_sync_triggered_at"] = lastTriggered.Time.UTC().Format(time.RFC3339)
	}
	if nextSyncAt != nil {
		sync["next_sync_at"] = nextSyncAt.UTC().Format(time.RFC3339)
	}

	return c.JSON(200, map[string]any{"connections": connections, "sync": sync})
}

// transactionExternalID returns a stable id for de-duplication: Enable
// Banking's entry_reference when the ASPSP provides one, otherwise a hash
// of the fields that make a transaction unique in practice.
func transactionExternalID(t Transaction) string {
	if t.EntryReference != "" {
		return t.EntryReference
	}
	counterparty := ""
	if t.Creditor.Name != "" {
		counterparty = t.Creditor.Name
	} else {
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

// SyncBank - POST /bank/sync - wrapped in requireAuth (see main.go)
// Fetches recent transactions for every account under the person's active
// bank connection(s) and stores new ones.
func (s *Service) SyncBank(c *echo.Context) error {
	if s.EB == nil {
		return c.JSON(503, "bank sync is not configured")
	}

	userID := auth.UserIDFromContext(c)

	rows, err := s.DB.Query(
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

	hasUnsynced := false
	for _, acc := range accounts {
		if !acc.lastSyncedAt.Valid {
			hasUnsynced = true
			break
		}
	}
	var lastTriggered sql.NullTime
	if err := s.DB.QueryRow("SELECT bank_sync_last_triggered_at FROM users WHERE id=$1", userID).Scan(&lastTriggered); err != nil {
		log.Println("Error querying bank_sync_last_triggered_at:", err)
	}
	if nextSyncAt := syncCooldownStatus(lastTriggered, hasUnsynced); nextSyncAt != nil {
		return c.JSON(429, map[string]any{
			"error":        "sync_rate_limited",
			"message":      "You can sync once a day - try again later.",
			"next_sync_at": nextSyncAt.UTC().Format(time.RFC3339),
		})
	}
	if _, err := s.DB.Exec("UPDATE users SET bank_sync_last_triggered_at=$1 WHERE id=$2", time.Now().UTC(), userID); err != nil {
		log.Println("Error updating bank_sync_last_triggered_at:", err)
	}

	fullWindowStart := time.Now().AddDate(0, 0, -RecentTransactionsDays)
	newCount := 0
	recategorizedCount := 0
	// Every page across every account - the debug download should show
	// everything the sync actually pulled, not just the first page.
	var debugPages []json.RawMessage

	// Loaded once for the whole sync, not per transaction.
	patterns := merchants.LoadMerchantPatterns()

	var country string
	if err := s.DB.QueryRow(`SELECT country FROM users WHERE id=$1`, userID).Scan(&country); err != nil {
		log.Println("Error querying user country for FSQ fallback scoping:", err)
	}

	rateLimited := false
	anyFailed := false
	for _, acc := range accounts {
		// First sync (no last_synced_at) covers the full window; later
		// syncs fetch only what's new since then (plus a small overlap),
		// keeping routine syncs cheap.
		windowStart := fullWindowStart
		if acc.lastSyncedAt.Valid {
			if overlapStart := acc.lastSyncedAt.Time.AddDate(0, 0, -syncOverlapDays); overlapStart.After(windowStart) {
				windowStart = overlapStart
			}
		}
		dateFrom := windowStart.Format("2006-01-02")

		accountFailed := false
		touched := touchedDays{}
		continuationKey := ""
		for page := 0; page < 20; page++ {
			txs, next, raw, err := s.EB.GetTransactionsPage(acc.uid, dateFrom, continuationKey)
			if len(raw) > 0 {
				// Saved even on error/decode failure - that's when the raw
				// response matters most.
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
				// transaction_amount.amount is always a positive string;
				// sign comes only from credit_debit_indicator. The account
				// holder is the creditor on CRDT and the debtor on DBIT, so
				// pick whichever side is the *other* party.
				counterparty := ""
				if t.CreditDebitIndicator == "CRDT" {
					if t.Debtor.Name != "" {
						counterparty = t.Debtor.Name
					} else {
						counterparty = t.Creditor.Name
					}
				} else {
					if t.Creditor.Name != "" {
						counterparty = t.Creditor.Name
					} else {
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
				category, cleanName, generic, fsqPlaceID := s.FSQ.CategorizeWithFallback(patterns, counterparty, description, t.CreditDebitIndicator, country)
				fp := merchants.Fingerprint(patterns, counterparty, description, t.CreditDebitIndicator)

				var merchantID uuid.NullUUID
				if fsqPlaceID != nil {
					id, merchErr := s.Payments.GetOrCreateMerchantByFSQPlace(*fsqPlaceID, *cleanName, category)
					if merchErr != nil {
						log.Println("Error resolving FSQ-sourced merchant during sync:", merchErr)
					} else {
						merchantID = uuid.NullUUID{UUID: id, Valid: true}
					}
				}

				var actualID uuid.UUID
				var existingSeriesID uuid.NullUUID
				var inserted bool
				var oldCategory sql.NullString
				var persistedCategory string
				err = s.DB.QueryRow(
					// "existing" captures the pre-upsert category (RETURNING
					// alone only sees the post-update row) - the only way to
					// tell "recategorized" from "rewrote the same category".
					`WITH existing AS (
					   SELECT category FROM bank_transactions WHERE account_id = $2 AND external_id = $3
					 )
					 INSERT INTO bank_transactions
					 (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, description, created_at,
					  status, transaction_id, balance_after_amount, balance_after_currency, debtor_iban, creditor_iban,
					  category, clean_merchant_name, merchant_category_code, fingerprint, category_generic, merchant_id)
					 VALUES ($1, $2, $3, NULLIF($4, '')::date, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, NULLIF($19, ''), $20, $21, $22)
					 ON CONFLICT (account_id, external_id) DO UPDATE SET
					   status = EXCLUDED.status,
					   transaction_id = EXCLUDED.transaction_id,
					   balance_after_amount = EXCLUDED.balance_after_amount,
					   balance_after_currency = EXCLUDED.balance_after_currency,
					   debtor_iban = EXCLUDED.debtor_iban,
					   creditor_iban = EXCLUDED.creditor_iban,
					   counterparty_name = EXCLUDED.counterparty_name,
					   category = EXCLUDED.category,
					   category_generic = EXCLUDED.category_generic,
					   clean_merchant_name = EXCLUDED.clean_merchant_name,
					   merchant_category_code = EXCLUDED.merchant_category_code,
					   merchant_id = EXCLUDED.merchant_id,
					   booking_date = COALESCE(EXCLUDED.booking_date, bank_transactions.booking_date)
					 RETURNING id, series_id, (xmax = 0), (SELECT category FROM existing), bank_transactions.category`,
					// fingerprint is deliberately absent from DO UPDATE SET -
					// a clustering identity key, computed once, never
					// reassigned on resync (see merchants.Fingerprint).
					// merchant_id, unlike fingerprint, is refreshed like
					// category/clean_merchant_name - a per-transaction cache
					// of the latest resolution, not a clustering identity key.
					txID, acc.id, transactionExternalID(t), t.BookingDate, amount,
					t.TransactionAmount.Currency, t.CreditDebitIndicator, counterparty,
					description, time.Now().UTC(),
					t.Status, t.TransactionID, balanceAmount, balanceCurrency, debtorIBAN, creditorIBAN,
					category, cleanName, t.MerchantCategoryCode, fp, generic, merchantID,
				).Scan(&actualID, &existingSeriesID, &inserted, &oldCategory, &persistedCategory)
				if err != nil {
					log.Println("Error saving transaction:", err)
					continue
				}
				touched.add(t.BookingDate)
				if inserted {
					newCount++
				} else if oldCategory.Valid && oldCategory.String != persistedCategory {
					// persistedCategory (not the freshly computed variable) -
					// a manual override's write is clamped back by a DB
					// trigger, so comparing against what actually landed
					// avoids reporting a blocked "recategorization".
					recategorizedCount++
				}
				if !existingSeriesID.Valid {
					if bookingDate, perr := time.Parse("2006-01-02", t.BookingDate); perr == nil {
						categoryEligible := merchants.RecurringEligible(category, generic)
						if attachErr := s.Payments.AttachTransactionToSeries(actualID, userID, fp, t.TransactionAmount.Currency, t.CreditDebitIndicator, amount, bookingDate, creditorIBAN, categoryEligible, merchantID); attachErr != nil {
							log.Println("Error attaching transaction to payment series:", attachErr)
						}
					}
				}
			}
			if next == "" {
				break
			}
			continuationKey = next
		}

		// Best-effort: rows left without a day_seq are healed by
		// balance.ResequenceUnsequenced at the next server start.
		if err := balance.Resequence(s.DB, acc.id, touched.dates()); err != nil {
			log.Println("Error sequencing transactions:", err)
		}

		// Balances have no "since when" concept - no pagination, no
		// watermark - so this always fetches the account's full current
		// balance set. Folded into the same accountFailed/anyFailed signal
		// as the transaction fetch: last_synced_at means "this account's
		// local data reflects Enable Banking as of this time," so a
		// balance-fetch failure must block that advance too, even when
		// transactions themselves succeeded.
		balances, _, err := s.EB.GetAccountBalances(acc.uid)
		if err != nil {
			log.Println("Error fetching balances:", err)
			accountFailed = true
			anyFailed = true
			if errors.Is(err, ErrASPSPRateLimited) {
				rateLimited = true
			}
		} else {
			for _, b := range balances {
				amount, err := strconv.ParseFloat(b.BalanceAmount.Amount, 64)
				if err != nil {
					log.Println("Error parsing balance amount:", err)
					continue
				}
				if _, err := s.DB.Exec(
					`INSERT INTO bank_account_balances
					 (account_id, balance_type, name, amount, currency, reference_date, last_synced_at, created_at)
					 VALUES ($1, $2, NULLIF($3, ''), $4, $5, NULLIF($6, '')::date, $7, $7)
					 ON CONFLICT (account_id, balance_type) DO UPDATE SET
					   name = EXCLUDED.name,
					   amount = EXCLUDED.amount,
					   currency = EXCLUDED.currency,
					   reference_date = EXCLUDED.reference_date,
					   last_synced_at = EXCLUDED.last_synced_at`,
					acc.id, b.BalanceType, b.Name, amount, b.BalanceAmount.Currency, b.ReferenceDate, time.Now().UTC(),
				); err != nil {
					log.Println("Error saving balance:", err)
				}
			}
		}

		if !accountFailed {
			// Only advance the watermark on a clean fetch, so a partial
			// failure retries from the same starting point next time.
			if _, err := s.DB.Exec("UPDATE bank_accounts SET last_synced_at=$1 WHERE id=$2", time.Now().UTC(), acc.id); err != nil {
				log.Println("Error updating last_synced_at:", err)
			}
		}
	}

	if combined, err := json.Marshal(map[string]any{"pages": debugPages}); err == nil {
		s.Debug.Save("transactions", combined)
	}

	// Self-heals payment_series membership/stat drift every sync, not just
	// on an on-demand Recategorize (see RecategorizeAll) - AttachTransactionToSeries
	// alone can't detect a series whose real member count drifted from its
	// stored occurrence_count (e.g. a disconnect/reconnect cycle leaving a
	// stale series that then reabsorbed transactions on top of an already-
	// inflated baseline). Best-effort: never worth failing the whole sync
	// response over.
	if err := s.Payments.ReconcileSeries(userID); err != nil {
		log.Println("Error reconciling payment series after sync:", err)
	}

	// Surface a failure rather than reporting 200 with "0 new" - the UI
	// needs to tell a real rate limit apart from "nothing changed".
	if rateLimited {
		return c.JSON(429, map[string]string{
			"error":   "aspsp_rate_limited",
			"message": "Your bank limits how often account data can be requested (a PSD2 rule, not something this app controls) - try syncing again later, ideally tomorrow.",
		})
	}
	if anyFailed {
		return c.JSON(502, map[string]string{"error": "sync_failed", "message": "Couldn't reach your bank - try again shortly."})
	}

	return c.JSON(200, map[string]int{"new_transactions": newCount, "recategorized": recategorizedCount})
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

// GetBankTransactions - GET /bank/transactions - wrapped in requireAuth (see main.go)
func (s *Service) GetBankTransactions(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)

	// No row-count LIMIT - RecentTransactionsDays already bounds this at
	// sync time; an earlier LIMIT 200 truncated the visible window below
	// what was actually synced.
	rows, err := s.DB.Query(
		`SELECT t.id, COALESCE(ba.name, ''), t.booking_date, t.amount, t.currency,
		        t.credit_debit, COALESCE(t.counterparty_name, ''), COALESCE(t.description, ''),
		        t.status, t.transaction_id, t.balance_after_amount, t.balance_after_currency,
		        t.debtor_iban, t.creditor_iban
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1
		 ORDER BY t.booking_date DESC NULLS LAST, COALESCE(t.day_seq, 0) DESC, t.id DESC`,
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

// DisconnectBank - DELETE /bank/connections/:id - wrapped in requireAuth
// (see main.go). Revokes the Enable Banking consent and deletes the local
// bank_connections row, which cascades to bank_accounts/bank_transactions -
// also how synced transaction data gets cleared.
func (s *Service) DisconnectBank(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	connID := c.Param("id")

	var sessionID string
	err := s.DB.QueryRow(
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

	// Best-effort: a revoke failure shouldn't block clearing our own copy.
	if s.EB != nil {
		if err := s.EB.DeleteSession(sessionID); err != nil {
			log.Println("Error revoking Enable Banking session:", err)
		}
	}

	tx, err := s.DB.Begin()
	if err != nil {
		log.Println("Error starting transaction:", err)
		return c.JSON(500, "internal server error")
	}
	defer tx.Rollback()

	// A payment_series whose only members belong to this connection is
	// about to be orphaned: bank_transactions cascades away with the
	// connection (00005_bank_sync.sql), but payment_series doesn't
	// (00003_payment_series.sql cascades only from users). Left alone, a
	// later reconnect+resync would silently reattach fresh transactions
	// onto that stale, stats-frozen row instead of starting clean - the
	// exact mechanism behind the occurrence_count drift this fix
	// addresses. Must run before the connection (and its cascade) is
	// deleted below, while the real member set is still visible.
	rows, err := tx.Query(
		`SELECT ps.id FROM payment_series ps
		 WHERE ps.user_id = $1
		   AND EXISTS (SELECT 1 FROM bank_transactions t JOIN bank_accounts ba ON ba.id=t.account_id WHERE t.series_id=ps.id AND ba.connection_id=$2)
		   AND NOT EXISTS (SELECT 1 FROM bank_transactions t JOIN bank_accounts ba ON ba.id=t.account_id WHERE t.series_id=ps.id AND ba.connection_id<>$2)`,
		userID, connID,
	)
	if err != nil {
		log.Println("Error finding series orphaned by disconnect:", err)
		return c.JSON(500, "internal server error")
	}
	var orphanedSeriesIDs []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			log.Println("Error scanning orphaned series:", err)
			return c.JSON(500, "internal server error")
		}
		orphanedSeriesIDs = append(orphanedSeriesIDs, id)
	}
	rows.Close()

	now := time.Now().UTC()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	for _, seriesID := range orphanedSeriesIDs {
		// A tracked item linked to a series about to be orphaned survives
		// as a manual item instead of dangling on a stale link - same
		// snapshot-then-detach path a user's own unlink action uses (see
		// server/items.go's unlinkItemSeries).
		var itemID uuid.UUID
		var itemType string
		err := tx.QueryRow(`SELECT id, type FROM tracked_items WHERE series_id=$1`, seriesID).Scan(&itemID, &itemType)
		if err != nil && err != sql.ErrNoRows {
			log.Println("Error finding item linked to orphaned series:", err)
			return c.JSON(500, "internal server error")
		}
		if err == nil {
			current, err := items.LoadSingleItem(tx, today, userID, itemID)
			if err != nil {
				log.Println("Error loading item before disconnect-detach:", err)
				return c.JSON(500, "internal server error")
			}
			lastLogged, err := time.Parse("2006-01-02", current.LastLogged)
			if err != nil {
				log.Println("Error parsing lastLogged before disconnect-detach:", err)
				return c.JSON(500, "internal server error")
			}
			predictedNext, err := time.Parse("2006-01-02", current.PredictedNext)
			if err != nil {
				log.Println("Error parsing predictedNext before disconnect-detach:", err)
				return c.JSON(500, "internal server error")
			}
			if err := items.DetachSeries(tx, itemID, itemType, current.AvgIntervalDays, lastLogged, predictedNext, current.Price); err != nil {
				log.Println("Error detaching item from orphaned series:", err)
				return c.JSON(500, "internal server error")
			}
		}

		if _, err := tx.Exec(`DELETE FROM payment_series WHERE id=$1`, seriesID); err != nil {
			log.Println("Error deleting orphaned payment series:", err)
			return c.JSON(500, "internal server error")
		}
	}

	if _, err := tx.Exec(
		"DELETE FROM bank_connections WHERE id=$1 AND user_id=$2", connID, userID,
	); err != nil {
		log.Println("Error deleting bank connection:", err)
		return c.JSON(500, "internal server error")
	}

	if err := tx.Commit(); err != nil {
		log.Println("Error committing bank disconnect:", err)
		return c.JSON(500, "internal server error")
	}

	return c.JSON(200, map[string]string{"status": "disconnected"})
}
