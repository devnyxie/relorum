package bank

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"time"

	"github.com/devnyxie/relorum/auth"
	"github.com/devnyxie/relorum/config"
	"github.com/devnyxie/relorum/debug"
	"github.com/devnyxie/relorum/fsq"
	"github.com/devnyxie/relorum/merchants"
	"github.com/devnyxie/relorum/payments"
	"github.com/devnyxie/relorum/redirect"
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

// How long a connection lasts before it must be renewed: as long as the
// bank allows, up to 180 days; 90 when its limit is unknown.
const (
	maxConsent     = 180 * 24 * time.Hour
	defaultConsent = 90 * 24 * time.Hour
)

func (s *Service) consentDuration(aspspName, aspspCountry string) time.Duration {
	aspsps, err := s.EB.ListASPSPs(aspspCountry)
	if err != nil {
		log.Println("Error looking up the bank's consent limit:", err)
		return defaultConsent
	}
	for _, a := range aspsps {
		if a.Name == aspspName && a.MaximumConsentValidity > 0 {
			return min(time.Duration(a.MaximumConsentValidity)*time.Second, maxConsent)
		}
	}
	return defaultConsent
}

// ListBankASPSPs - GET /bank/aspsps?country=AT. Enable Banking's live
// directory for that market (see ASPSPsFor), so the frontend gets the
// exact ASPSP `name`/`country` to connect to instead of a hardcoded guess.
func (s *Service) ListBankASPSPs(c *echo.Context) error {
	if s.EB == nil {
		return c.JSON(503, "bank sync is not configured")
	}
	country := c.QueryParam("country")
	aspsps, err := s.EB.ASPSPsFor(country)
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
	// The app page the consent flow returns to; Settings when empty.
	ReturnTo string `json:"return_to"`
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
		"INSERT INTO bank_auth_requests (state, user_id, aspsp_name, aspsp_country, return_to, created_at) VALUES ($1, $2, $3, $4, NULLIF($5, ''), $6)",
		state, userID, req.ASPSPName, req.ASPSPCountry, redirect.SafePath(req.ReturnTo), time.Now().UTC(),
	)
	if err != nil {
		log.Println("Error creating bank auth request:", err)
		return c.JSON(500, "internal server error")
	}

	redirectURL := config.APIURL() + "/bank/callback"
	validUntil := time.Now().Add(s.consentDuration(req.ASPSPName, req.ASPSPCountry))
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

	var userID uuid.UUID
	var aspspName, aspspCountry string
	var returnTo sql.NullString
	state, stateErr := uuid.Parse(c.QueryParam("state"))
	found := false
	if stateErr == nil {
		err := s.DB.QueryRow(
			"SELECT user_id, aspsp_name, aspsp_country, return_to FROM bank_auth_requests WHERE state=$1",
			state,
		).Scan(&userID, &aspspName, &aspspCountry, &returnTo)
		if err != nil && err != sql.ErrNoRows {
			log.Println("Error looking up bank auth request:", err)
		}
		found = err == nil
	}
	back := func(result string) error {
		return c.Redirect(http.StatusFound, config.PublicURL()+callbackDestination(returnTo.String, result))
	}

	if c.QueryParam("error") != "" {
		if found {
			_, _ = s.DB.Exec("DELETE FROM bank_auth_requests WHERE state=$1", state)
		}
		return back("denied")
	}

	code := c.QueryParam("code")
	if code == "" || !found {
		return back("error")
	}

	session, rawSession, err := s.EB.CreateSession(code)
	// Saved even on error/decode failure, when the raw response matters most.
	s.Debug.Save("session", rawSession)
	if err != nil {
		log.Println("Error creating Enable Banking session:", err)
		return back("error")
	}

	connID, err := s.storeSession(userID, aspspName, aspspCountry, session, rawSession)
	if err != nil {
		log.Println("Error saving bank connection:", err)
		return back("error")
	}

	_, _ = s.DB.Exec("DELETE FROM bank_auth_requests WHERE state=$1", state)

	if err := user.AdoptFirstBankCurrency(s.DB, userID, connID); err != nil {
		log.Println("Error aligning user currency with bank account:", err)
	}
	// The first sync belongs to the connection, not to whichever page the
	// browser lands on - it starts here, once, and the page just follows it.
	if _, _, err := s.startSync(userID, connID, TriggerConnect, requestPSU(c)); err != nil {
		log.Println("Error starting first bank sync:", err)
	}

	return back("connected")
}

const bankSettingsPath = "/settings/bank"

// callbackDestination is the app page (with ?bank=<result>) the consent
// flow lands on: the stored return path when it is one of ours, else
// Settings.
func callbackDestination(returnTo, result string) string {
	u, err := url.Parse(redirect.SafePath(returnTo))
	if err != nil || u.Path == "" {
		u = &url.URL{Path: bankSettingsPath}
	}
	q := u.Query()
	q.Set("bank", result)
	u.RawQuery = q.Encode()
	return u.String()
}

type bankAccountStatus struct {
	ID       uuid.UUID `json:"id"`
	IBAN     string    `json:"iban"`
	Name     string    `json:"name"`
	Currency string    `json:"currency"`
}

type bankConnectionStatus struct {
	ID        uuid.UUID `json:"id"`
	ASPSPName string    `json:"aspsp_name"`
	// The user's own name for it; nil shows the bank's.
	Name         *string             `json:"name"`
	ASPSPCountry string              `json:"aspsp_country"`
	Status       string              `json:"status"`
	ValidUntil   *time.Time          `json:"valid_until"`
	Accounts     []bankAccountStatus `json:"accounts"`
	Sync         syncStatus          `json:"sync"`
}

type syncStatus struct {
	// nil = a sync can be started right now.
	NextSyncAt *time.Time `json:"next_sync_at"`
	Run        *syncRun   `json:"run"`
}

// GetBankStatus - GET /bank/status - wrapped in requireAuth (see main.go)
func (s *Service) GetBankStatus(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)

	rows, err := s.DB.Query(
		"SELECT id, aspsp_name, custom_name, aspsp_country, status, valid_until FROM bank_connections WHERE user_id=$1 AND status='active' ORDER BY created_at DESC",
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
		if err := rows.Scan(&conn.ID, &conn.ASPSPName, &conn.Name, &conn.ASPSPCountry, &conn.Status, &conn.ValidUntil); err != nil {
			log.Println("Error scanning bank connection:", err)
			continue
		}
		connections = append(connections, conn)
	}

	for i := range connections {
		accRows, err := s.DB.Query(
			"SELECT id, COALESCE(iban, ''), COALESCE(name, ''), currency FROM accounts WHERE connection_id=$1 ORDER BY created_at, id",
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

	// The top-level sync sums the banks up: a sync is possible if any bank
	// can sync, otherwise the soonest bank's cooldown.
	var overall syncStatus
	canSyncAny := false
	for i := range connections {
		connID := connections[i].ID
		_, nextAt, err := s.syncEligibility(userID, connID, TriggerManual)
		if err != nil {
			log.Println("Error checking bank sync eligibility:", err)
		}
		var next *time.Time
		if nextAt.After(time.Now()) {
			next = &nextAt
		}
		run, err := s.latestSyncRun(userID, &connID)
		if err != nil {
			log.Println("Error loading bank sync run:", err)
		}
		connections[i].Sync = syncStatus{NextSyncAt: next, Run: run}
		if next == nil {
			canSyncAny = true
		} else if overall.NextSyncAt == nil || next.Before(*overall.NextSyncAt) {
			overall.NextSyncAt = next
		}
	}
	if canSyncAny {
		overall.NextSyncAt = nil
	}
	overall.Run, err = s.latestSyncRun(userID, nil)
	if err != nil {
		log.Println("Error loading latest bank sync run:", err)
	}

	return c.JSON(200, map[string]any{"connections": connections, "sync": overall})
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
		 JOIN accounts ba ON ba.id = t.account_id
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
// (see main.go). Revokes the Enable Banking consent and forgets the
// connection's bank data (see forgetConnection).
func (s *Service) DisconnectBank(c *echo.Context) error {
	userID := auth.UserIDFromContext(c)
	connID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return c.JSON(404, "connection not found")
	}

	var sessionID string
	err = s.DB.QueryRow(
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

	if err := s.forgetConnection(userID, connID); err != nil {
		log.Println("Error disconnecting bank:", err)
		return c.JSON(500, "internal server error")
	}
	return c.JSON(200, map[string]string{"status": "disconnected"})
}

// forgetConnection deletes a connection and its bank data. The accounts
// outlive it (00053), so a reconnect lands back on them with their owner
// labels and the bills items follow. A series no item follows is rebuilt by
// the next sync instead of reattaching onto stale stats.
func (s *Service) forgetConnection(userID, connID uuid.UUID) error {
	tx, err := s.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, step := range []struct{ what, query string }{
		{"transactions", `DELETE FROM bank_transactions WHERE account_id IN (SELECT id FROM accounts WHERE connection_id=$1 AND user_id=$2)`},
		{"balances", `DELETE FROM bank_account_balances WHERE account_id IN (SELECT id FROM accounts WHERE connection_id=$1 AND user_id=$2)`},
		{"payment series", `DELETE FROM payment_series ps WHERE ps.account_id IN (SELECT id FROM accounts WHERE connection_id=$1 AND user_id=$2)
		   AND NOT EXISTS (SELECT 1 FROM item_rules r WHERE r.series_id = ps.id)`},
		{"sync state", `UPDATE accounts SET last_synced_at=NULL WHERE connection_id=$1 AND user_id=$2`},
		{"connection", `DELETE FROM bank_connections WHERE id=$1 AND user_id=$2`},
	} {
		if _, err := tx.Exec(step.query, connID, userID); err != nil {
			return fmt.Errorf("clearing %s: %w", step.what, err)
		}
	}
	return tx.Commit()
}

// RevokeAllForUser revokes every Enable Banking consent the user holds -
// before their account is deleted, which cascades away our own copies.
// Best-effort per connection, like DisconnectBank.
func (s *Service) RevokeAllForUser(userID uuid.UUID) error {
	if s.EB == nil {
		return nil
	}
	rows, err := s.DB.Query("SELECT session_id FROM bank_connections WHERE user_id=$1", userID)
	if err != nil {
		return err
	}
	var sessionIDs []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		sessionIDs = append(sessionIDs, id)
	}
	rows.Close()
	for _, id := range sessionIDs {
		if err := s.EB.DeleteSession(id); err != nil {
			log.Println("Error revoking Enable Banking session:", err)
		}
	}
	return nil
}
