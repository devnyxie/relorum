// Package bank is the Enable Banking integration: consent flow, sync, and
// the transaction/status HTTP API, plus the raw-response export/debug
// helpers built on top of the same client.
package bank

import (
	"bytes"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

// ErrASPSPRateLimited marks the bank itself (not Enable Banking) refusing
// the request - PSD2 only guarantees a handful of account-info requests
// per day when the ASPSP has no real-time interface. SyncBank checks this
// with errors.Is to tell the user to wait rather than that the request
// was malformed.
var ErrASPSPRateLimited = errors.New("aspsp rate limit exceeded")

// EnableBankingClient talks to Enable Banking (enablebanking.com), a
// licensed PSD2 account information service provider aggregating bank
// APIs behind one REST API + hosted consent flow, so this app never needs
// its own PSD2/TPP registration or eIDAS certificates.
type EnableBankingClient struct {
	AppID      string
	PrivateKey *rsa.PrivateKey
	BaseURL    string
	HTTPClient *http.Client
}

func NewEnableBankingClientFromEnv() (*EnableBankingClient, error) {
	appID := os.Getenv("ENABLE_BANKING_APP_ID")
	if appID == "" {
		return nil, fmt.Errorf("ENABLE_BANKING_APP_ID is not set")
	}

	keyPEM := os.Getenv("ENABLE_BANKING_PRIVATE_KEY")
	if keyPEM == "" {
		keyPath := os.Getenv("ENABLE_BANKING_PRIVATE_KEY_PATH")
		if keyPath == "" {
			return nil, fmt.Errorf("neither ENABLE_BANKING_PRIVATE_KEY nor ENABLE_BANKING_PRIVATE_KEY_PATH is set")
		}
		raw, err := os.ReadFile(keyPath)
		if err != nil {
			return nil, fmt.Errorf("reading ENABLE_BANKING_PRIVATE_KEY_PATH: %w", err)
		}
		keyPEM = string(raw)
	}

	key, err := parseRSAPrivateKey(keyPEM)
	if err != nil {
		return nil, fmt.Errorf("parsing Enable Banking private key: %w", err)
	}

	baseURL := os.Getenv("ENABLE_BANKING_BASE_URL")
	if baseURL == "" {
		baseURL = "https://api.enablebanking.com"
	}

	return &EnableBankingClient{
		AppID:      appID,
		PrivateKey: key,
		BaseURL:    baseURL,
		HTTPClient: &http.Client{Timeout: 30 * time.Second},
	}, nil
}

func parseRSAPrivateKey(pemStr string) (*rsa.PrivateKey, error) {
	block, _ := pem.Decode([]byte(pemStr))
	if block == nil {
		return nil, fmt.Errorf("no PEM block found")
	}
	if key, err := x509.ParsePKCS1PrivateKey(block.Bytes); err == nil {
		return key, nil
	}
	keyAny, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return nil, err
	}
	key, ok := keyAny.(*rsa.PrivateKey)
	if !ok {
		return nil, fmt.Errorf("private key is not RSA")
	}
	return key, nil
}

// authToken signs a short-lived RS256 JWT per Enable Banking's auth scheme
// - the `kid` header carries the registered application ID; this token,
// not an API key, authenticates each request.
func (c *EnableBankingClient) authToken() (string, error) {
	now := time.Now()
	token := jwt.NewWithClaims(jwt.SigningMethodRS256, jwt.MapClaims{
		"iss": "enablebanking.com",
		"aud": "api.enablebanking.com",
		"iat": now.Unix(),
		"exp": now.Add(5 * time.Minute).Unix(),
	})
	token.Header["kid"] = c.AppID
	return token.SignedString(c.PrivateKey)
}

// do returns the raw response body alongside decoding it into out, so
// callers that need the exact raw shape (see server/debug) can get it.
func (c *EnableBankingClient) do(method, path string, body any, out any) ([]byte, error) {
	var reqBody io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		reqBody = bytes.NewReader(b)
	}

	req, err := http.NewRequest(method, c.BaseURL+path, reqBody)
	if err != nil {
		return nil, err
	}

	tok, err := c.authToken()
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+tok)
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}

	if resp.StatusCode >= 300 {
		err := fmt.Errorf("enable banking %s %s: %d: %s", method, path, resp.StatusCode, string(respBody))
		if resp.StatusCode == 429 && strings.Contains(string(respBody), "ASPSP_RATE_LIMIT_EXCEEDED") {
			err = fmt.Errorf("%w: %s", ErrASPSPRateLimited, err)
		}
		return respBody, err
	}

	if out != nil {
		if err := json.Unmarshal(respBody, out); err != nil {
			return respBody, fmt.Errorf("decoding response from %s %s: %w", method, path, err)
		}
	}
	return respBody, nil
}

type ASPSP struct {
	Name    string `json:"name"`
	Country string `json:"country"`
	Logo    string `json:"logo"`
	BIC     string `json:"bic"`
	Beta    bool   `json:"beta"`
}

type listASPSPsResponse struct {
	ASPSPs []ASPSP `json:"aspsps"`
}

// ListASPSPs looks up the exact ASPSP `name` for a country - Erste Group
// uses a different local brand per market, so this is looked up live
// rather than hardcoded.
func (c *EnableBankingClient) ListASPSPs(country string) ([]ASPSP, error) {
	path := "/aspsps"
	if country != "" {
		path += "?country=" + country
	}
	var out listASPSPsResponse
	if _, err := c.do(http.MethodGet, path, nil, &out); err != nil {
		return nil, err
	}
	return out.ASPSPs, nil
}

type startAuthRequest struct {
	Access      startAuthAccess `json:"access"`
	ASPSP       startAuthASPSP  `json:"aspsp"`
	State       string          `json:"state"`
	RedirectURL string          `json:"redirect_url"`
	PSUType     string          `json:"psu_type"`
}

type startAuthAccess struct {
	ValidUntil string `json:"valid_until"`
}

type startAuthASPSP struct {
	Name    string `json:"name"`
	Country string `json:"country"`
}

type startAuthResponse struct {
	URL string `json:"url"`
}

// StartAuth begins the consent flow: the returned URL is where the browser
// should be sent so the person can log into their bank and approve access.
// Enable Banking redirects back to redirectURL with ?code=...&state=state
// once they do.
func (c *EnableBankingClient) StartAuth(aspspName, aspspCountry, redirectURL, state string, validUntil time.Time) (string, error) {
	req := startAuthRequest{
		Access:      startAuthAccess{ValidUntil: validUntil.UTC().Format(time.RFC3339)},
		ASPSP:       startAuthASPSP{Name: aspspName, Country: aspspCountry},
		State:       state,
		RedirectURL: redirectURL,
		PSUType:     "personal",
	}
	var out startAuthResponse
	if _, err := c.do(http.MethodPost, "/auth", req, &out); err != nil {
		return "", err
	}
	return out.URL, nil
}

type createSessionRequest struct {
	Code string `json:"code"`
}

type SessionAccount struct {
	UID       string `json:"uid"`
	AccountID any    `json:"account_id"`
	// all_account_ids is deliberately not modeled - nothing reads it, and
	// its actual shape (an array of identifier objects, not strings - this
	// broke decoding in production against a real Erste account) isn't
	// worth pinning down for a field with no consumer.
	Currency string `json:"currency"`
	Name     string `json:"name"`
}

type Session struct {
	SessionID string           `json:"session_id"`
	Accounts  []SessionAccount `json:"accounts"`
}

// CreateSession exchanges the one-time `code` from the consent redirect for
// a session, which carries the list of accounts the person granted access
// to (their `uid` is what later transaction fetches use, not the IBAN).
// Also returns the raw response body - see server/debug.
func (c *EnableBankingClient) CreateSession(code string) (*Session, []byte, error) {
	var out Session
	raw, err := c.do(http.MethodPost, "/sessions", createSessionRequest{Code: code}, &out)
	if err != nil {
		return nil, raw, err
	}
	return &out, raw, nil
}

// DeleteSession revokes an active consent session - Enable Banking closes
// the PSU's bank consent automatically where the ASPSP supports it.
func (c *EnableBankingClient) DeleteSession(sessionID string) error {
	_, err := c.do(http.MethodDelete, "/sessions/"+sessionID, nil, nil)
	return err
}

type TransactionAmount struct {
	Currency string `json:"currency"`
	Amount   string `json:"amount"`
}

type TransactionParty struct {
	Name string `json:"name"`
}

// TransactionAccountRef is debtor_account/creditor_account - only the IBAN
// is modeled since that's the only sub-field ever populated in real
// responses seen so far (postal_address, private_id etc. are always null).
type TransactionAccountRef struct {
	IBAN string `json:"iban"`
}

type Transaction struct {
	EntryReference          string                 `json:"entry_reference"`
	TransactionID           string                 `json:"transaction_id"`
	Status                  string                 `json:"status"`
	BookingDate             string                 `json:"booking_date"`
	TransactionAmount       TransactionAmount      `json:"transaction_amount"`
	BalanceAfterTransaction *TransactionAmount     `json:"balance_after_transaction"`
	CreditDebitIndicator    string                 `json:"credit_debit_indicator"`
	Creditor                *TransactionParty      `json:"creditor"`
	Debtor                  *TransactionParty      `json:"debtor"`
	CreditorAccount         *TransactionAccountRef `json:"creditor_account"`
	DebtorAccount           *TransactionAccountRef `json:"debtor_account"`
	RemittanceInformation   []string               `json:"remittance_information"`
	// Not currently populated by Erste (confirmed null across a real
	// 50-transaction sample) - modeled ahead of use, see
	// server/db/migrations/00005_bank_sync.sql.
	MerchantCategoryCode string `json:"merchant_category_code"`
}

type transactionsResponse struct {
	Transactions    []Transaction `json:"transactions"`
	ContinuationKey string        `json:"continuation_key"`
}

// GetTransactionsPage fetches one page of transactions for an account.
// Pass the previous response's ContinuationKey to fetch the next page, or
// "" for the first page. Also returns the raw response body - see
// server/debug.
func (c *EnableBankingClient) GetTransactionsPage(accountUID, dateFrom, continuationKey string) ([]Transaction, string, []byte, error) {
	path := fmt.Sprintf("/accounts/%s/transactions", accountUID)
	sep := "?"
	if dateFrom != "" {
		path += sep + "date_from=" + dateFrom
		sep = "&"
	}
	if continuationKey != "" {
		path += sep + "continuation_key=" + continuationKey
	}
	var out transactionsResponse
	raw, err := c.do(http.MethodGet, path, nil, &out)
	if err != nil {
		return nil, "", raw, err
	}
	return out.Transactions, out.ContinuationKey, raw, nil
}

// AccountBalance is one balance view Enable Banking reports for an
// account (Berlin Group AIS convention allows several simultaneous views
// per account, e.g. closingBooked vs interimAvailable - see
// server/db/migrations/00009_bank_account_balances.sql). Only fields this
// app actually persists are modeled - same caution as
// TransactionAccountRef above, since there's no captured sample response
// confirming which optional fields (credit_limit_included,
// last_change_date_time) a given ASPSP actually populates.
type AccountBalance struct {
	BalanceType   string            `json:"balance_type"`
	BalanceAmount TransactionAmount `json:"balance_amount"`
	ReferenceDate string            `json:"reference_date"`
}

type balancesResponse struct {
	Balances []AccountBalance `json:"balances"`
}

// GetAccountBalances fetches an account's current balances (one entry per
// balance_type the ASPSP reports). Also returns the raw response body -
// same convention as GetTransactionsPage.
func (c *EnableBankingClient) GetAccountBalances(accountUID string) ([]AccountBalance, []byte, error) {
	var out balancesResponse
	raw, err := c.do(http.MethodGet, fmt.Sprintf("/accounts/%s/balances", accountUID), nil, &out)
	if err != nil {
		return nil, raw, err
	}
	return out.Balances, raw, nil
}
