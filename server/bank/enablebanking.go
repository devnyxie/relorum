// Package bank is the Enable Banking integration: consent flow, sync, and
// the transaction/status HTTP API, plus the export built on the same client.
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
	psu        *PSU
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

// PSU identifies the account holder behind a read they asked for. Banks
// don't count such reads toward the daily unattended limit.
type PSU struct {
	IP        string
	UserAgent string
}

// ForPSU is a client whose requests are made on the account holder's
// behalf; nil psu means unattended.
func (c *EnableBankingClient) ForPSU(psu *PSU) *EnableBankingClient {
	if c == nil {
		return nil
	}
	clone := *c
	clone.psu = psu
	return &clone
}

func (c *EnableBankingClient) do(method, path string, body any, out any) error {
	var reqBody io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reqBody = bytes.NewReader(b)
	}

	req, err := http.NewRequest(method, c.BaseURL+path, reqBody)
	if err != nil {
		return err
	}

	tok, err := c.authToken()
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+tok)
	req.Header.Set("Content-Type", "application/json")
	if c.psu != nil {
		req.Header.Set("Psu-Ip-Address", c.psu.IP)
		req.Header.Set("Psu-User-Agent", c.psu.UserAgent)
	}

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return err
	}

	if resp.StatusCode >= 300 {
		err := fmt.Errorf("enable banking %s %s: %d: %s", method, path, resp.StatusCode, string(respBody))
		if resp.StatusCode == 429 && strings.Contains(string(respBody), "ASPSP_RATE_LIMIT_EXCEEDED") {
			err = fmt.Errorf("%w: %s", ErrASPSPRateLimited, err)
		}
		return err
	}

	if out != nil {
		if err := json.Unmarshal(respBody, out); err != nil {
			return fmt.Errorf("decoding response from %s %s: %w", method, path, err)
		}
	}
	return nil
}

type ASPSP struct {
	Name    string `json:"name"`
	Country string `json:"country"`
	Logo    string `json:"logo"`
	BIC     string `json:"bic"`
	Beta    bool   `json:"beta"`
	// Seconds; the longest consent this bank grants.
	MaximumConsentValidity int `json:"maximum_consent_validity"`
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
	if err := c.do(http.MethodGet, path, nil, &out); err != nil {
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
	if err := c.do(http.MethodPost, "/auth", req, &out); err != nil {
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
	// Stable across sessions, unlike UID - what identifies the account.
	IdentificationHash string `json:"identification_hash"`
}

type Session struct {
	SessionID string           `json:"session_id"`
	Accounts  []SessionAccount `json:"accounts"`
	Access    struct {
		ValidUntil time.Time `json:"valid_until"`
	} `json:"access"`
	// Each account exactly as sent: its full details come only in this
	// response, with no endpoint to fetch them again (ExportEnableBanking).
	AccountsRaw []json.RawMessage `json:"-"`
}

func (s *Session) UnmarshalJSON(b []byte) error {
	type plain Session
	var p plain
	if err := json.Unmarshal(b, &p); err != nil {
		return err
	}
	var raw struct {
		Accounts []json.RawMessage `json:"accounts"`
	}
	if err := json.Unmarshal(b, &raw); err != nil {
		return err
	}
	*s = Session(p)
	s.AccountsRaw = raw.Accounts
	return nil
}

// CreateSession exchanges the one-time `code` from the consent redirect for
// a session, which carries the list of accounts the person granted access
// to (their `uid` is what later transaction fetches use, not the IBAN).
func (c *EnableBankingClient) CreateSession(code string) (*Session, error) {
	var out Session
	if err := c.do(http.MethodPost, "/sessions", createSessionRequest{Code: code}, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// DeleteSession revokes an active consent session - Enable Banking closes
// the PSU's bank consent automatically where the ASPSP supports it.
func (c *EnableBankingClient) DeleteSession(sessionID string) error {
	return c.do(http.MethodDelete, "/sessions/"+sessionID, nil, nil)
}

type TransactionAmount struct {
	Currency string `json:"currency"`
	Amount   string `json:"amount"`
}

// TransactionParty (debtor/creditor) is always a present object in Enable
// Banking's own responses, even when nothing is known about that side (an
// empty name, every other field null) - never the bare null a *TransactionParty
// would produce for the side this app doesn't track (see Transaction.Debtor/
// Creditor below). private_id/postal_address/contact_details/organisation_id
// are modeled only so the keys exist - this app has never captured real
// values for them.
type TransactionParty struct {
	Name           string `json:"name"`
	PrivateID      any    `json:"private_id"`
	PostalAddress  any    `json:"postal_address"`
	ContactDetails any    `json:"contact_details"`
	OrganisationID any    `json:"organisation_id"`
}

// TransactionAccountRef is debtor_account/creditor_account - only the IBAN
// is a real field this app persists; `other` is modeled solely because
// Enable Banking's schema expects the key present (always null in every
// sample response seen so far).
type TransactionAccountRef struct {
	IBAN  string `json:"iban"`
	Other any    `json:"other"`
}

type Transaction struct {
	EntryReference string `json:"entry_reference"`
	TransactionID  string `json:"transaction_id,omitempty"`
	Status         string `json:"status,omitempty"`
	// omitempty: booking_date is nullable in transactions (an ASPSP
	// doesn't always report it) - an empty string fails Enable Banking's
	// own date validation, so a missing value must be an absent key, not
	// "" (same reasoning as AccountBalance.ReferenceDate below).
	BookingDate             string             `json:"booking_date,omitempty"`
	TransactionAmount       TransactionAmount  `json:"transaction_amount"`
	BalanceAfterTransaction *TransactionAmount `json:"balance_after_transaction"`
	CreditDebitIndicator    string             `json:"credit_debit_indicator"`
	// Always non-nil (see TransactionParty) - the side this app doesn't
	// track for a given transaction gets an empty TransactionParty{}, not a
	// nil pointer, to match Enable Banking's own "always an object" shape.
	Creditor              TransactionParty       `json:"creditor"`
	Debtor                TransactionParty       `json:"debtor"`
	CreditorAccount       *TransactionAccountRef `json:"creditor_account"`
	DebtorAccount         *TransactionAccountRef `json:"debtor_account"`
	RemittanceInformation []string               `json:"remittance_information"`
	// Not currently populated by Erste (confirmed null across a real
	// 50-transaction sample) - modeled ahead of use, see
	// server/db/migrations/00005_bank_sync.sql.
	MerchantCategoryCode string `json:"merchant_category_code,omitempty"`
	// The remaining fields below are never populated by this app - Erste
	// sends them as null across every real response seen so far - but the
	// keys must still be present for Enable Banking's own schema
	// validation of a resubmitted payload (see the "Full account export").
	Note                                    any `json:"note"`
	ValueDate                               any `json:"value_date"`
	DebtorAgent                             any `json:"debtor_agent"`
	ExchangeRate                            any `json:"exchange_rate"`
	CreditorAgent                           any `json:"creditor_agent"`
	ReferenceNumber                         any `json:"reference_number"`
	TransactionDate                         any `json:"transaction_date"`
	BankTransactionCode                     any `json:"bank_transaction_code"`
	ReferenceNumberSchema                   any `json:"reference_number_schema"`
	DebtorAccountAdditionalIdentification   any `json:"debtor_account_additional_identification"`
	CreditorAccountAdditionalIdentification any `json:"creditor_account_additional_identification"`
}

// Counterparty is the other party: the debtor of money received, the
// creditor of money paid. Never the account holder's own side, which some
// banks fill in alone when they leave the other out (a card refund, a fee).
func (t Transaction) Counterparty() string {
	if t.CreditDebitIndicator == "CRDT" {
		return t.Debtor.Name
	}
	return t.Creditor.Name
}

type transactionsResponse struct {
	Transactions    []Transaction `json:"transactions"`
	ContinuationKey string        `json:"continuation_key"`
}

// GetTransactionsPage fetches one page of transactions for an account.
// Pass the previous response's ContinuationKey to fetch the next page, or
// "" for the first page.
func (c *EnableBankingClient) GetTransactionsPage(accountUID, dateFrom, continuationKey string) ([]Transaction, string, error) {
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
	if err := c.do(http.MethodGet, path, nil, &out); err != nil {
		return nil, "", err
	}
	return out.Transactions, out.ContinuationKey, nil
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
	// Enable Banking's schema requires the `name`/`reference_date` keys on
	// every balance - omitempty drops the key entirely once the value is
	// empty, which fails validation just as badly as sending "". Pointers
	// so a balance this app doesn't have the value for (synced before the
	// name column existed, or a balance_type with no reference date, e.g.
	// interimAvailable) serializes as an explicit null, matching the real
	// wire format instead of guessing at a placeholder value.
	Name          *string           `json:"name"`
	BalanceType   string            `json:"balance_type"`
	BalanceAmount TransactionAmount `json:"balance_amount"`
	ReferenceDate *string           `json:"reference_date"`
	// Never populated by Erste (always null in every real response seen so
	// far) - modeled only so the keys are present, same reasoning as
	// Transaction's trailing always-null fields above.
	LastCommittedTransaction any `json:"last_committed_transaction"`
	LastChangeDateTime       any `json:"last_change_date_time"`
}

// balanceTypeNames is the Berlin Group / NextGenPSD2 ExternalBalanceType1Code
// codelist - the fixed, standardized set balance_type is drawn from, and
// where Enable Banking's own `name` values (e.g. "Interim booked balance"
// for ITBD) come from in the first place. Used as a fallback in
// server/bank/export.go for balances synced before this app captured
// Enable Banking's own name verbatim (see bank_account_balances.name) -
// deriving the standard label from the code is correct here, not a guess,
// since the codelist is exactly what defines what each code means.
var balanceTypeNames = map[string]string{
	"OPBD": "Opening booked balance",
	"ITBD": "Interim booked balance",
	"CLBD": "Closing booked balance",
	"CLAV": "Closing available balance",
	"FWAV": "Forward available balance",
	"ITAV": "Interim available balance",
	"XPCD": "Expected balance",
	"OTHR": "Other balance",
	"PRCD": "Previously closed booked balance",
	"VALU": "Value-dated balance",
	"INFO": "Information balance",
}

// BalanceTypeName returns the standard Berlin Group display name for a
// balance_type code, or the code itself if it's outside the known codelist.
func BalanceTypeName(balanceType string) string {
	if name, ok := balanceTypeNames[balanceType]; ok {
		return name
	}
	return balanceType
}

type balancesResponse struct {
	Balances []AccountBalance `json:"balances"`
}

// GetAccountBalances fetches an account's current balances (one entry per
// balance_type the ASPSP reports).
func (c *EnableBankingClient) GetAccountBalances(accountUID string) ([]AccountBalance, error) {
	var out balancesResponse
	if err := c.do(http.MethodGet, fmt.Sprintf("/accounts/%s/balances", accountUID), nil, &out); err != nil {
		return nil, err
	}
	return out.Balances, nil
}
