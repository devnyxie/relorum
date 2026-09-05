package bank

import (
	"encoding/json"
	"log"
	"time"

	"github.com/devnyxie/jinsei-loop/auth"
	"github.com/labstack/echo/v5"
)

type exportAccount struct {
	Info         json.RawMessage   `json:"info"`
	Transactions []json.RawMessage `json:"transactions"`
	Balances     []json.RawMessage `json:"balances"`
	// Always empty - mirrors a field present in Enable Banking's own
	// reference export tooling that's never actually populated there
	// either. Kept only so this export's shape matches that tool's
	// output exactly, not because anything here fills it in.
	RawData json.RawMessage `json:"raw_data"`
}

var emptyExportRawData = json.RawMessage(`{"transactions": [], "balances": {}, "details": {}}`)

// ExportEnableBanking - GET /admin/debug/export - wrapped in
// requireAuth(requireAdmin(...)) (see main.go). The "session"/
// "transactions" debug downloads above only replay whatever raw payload
// the *last* ConnectBank or SyncBank call happened to capture - useful
// for auditing that exact round trip, but often stale or (for an
// incremental sync) only covering a few days. This instead makes fresh
// live calls for the caller's own connected accounts, ignoring
// last_synced_at entirely, and bundles per-account info + full transaction
// history + current balances into one file - the same shape Enable
// Banking's own reference export scripts produce.
func (s *Service) ExportEnableBanking(c *echo.Context) error {
	if s.EB == nil {
		return c.JSON(503, "bank sync is not configured")
	}

	userID := auth.UserIDFromContext(c)

	rows, err := s.DB.Query(
		`SELECT ba.account_uid, ba.info FROM bank_accounts ba
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND bc.status = 'active'`,
		userID,
	)
	if err != nil {
		log.Println("Error querying bank accounts to export:", err)
		return c.JSON(500, "internal server error")
	}
	type acctInfo struct {
		uid  string
		info []byte
	}
	var accts []acctInfo
	for rows.Next() {
		var row acctInfo
		if err := rows.Scan(&row.uid, &row.info); err != nil {
			continue
		}
		accts = append(accts, row)
	}
	rows.Close()

	if len(accts) == 0 {
		return c.JSON(404, "no connected bank accounts for this user")
	}

	dateFrom := time.Now().AddDate(0, 0, -RecentTransactionsDays).Format("2006-01-02")
	accounts := []exportAccount{}

	for _, acct := range accts {
		uid := acct.uid
		info := acct.info
		if info == nil {
			// Only possible for accounts connected before the server
			// started capturing this (see server/db/migrations/00005_bank_sync.sql) -
			// Enable Banking has no way to hand it back after the fact.
			info = []byte("null")
		}

		txRaw := []json.RawMessage{}
		continuationKey := ""
		for page := 0; page < 20; page++ {
			_, next, raw, err := s.EB.GetTransactionsPage(uid, dateFrom, continuationKey)
			if err != nil {
				log.Println("Error fetching transactions for export:", err)
				break
			}
			var rawPage struct {
				Transactions []json.RawMessage `json:"transactions"`
			}
			if err := json.Unmarshal(raw, &rawPage); err == nil {
				txRaw = append(txRaw, rawPage.Transactions...)
			}
			if next == "" {
				break
			}
			continuationKey = next
		}

		balances, _, err := s.EB.GetAccountBalances(uid)
		if err != nil {
			log.Println("Error fetching balances for export:", err)
			balances = []json.RawMessage{}
		}

		accounts = append(accounts, exportAccount{
			Info:         json.RawMessage(info),
			Transactions: txRaw,
			Balances:     balances,
			RawData:      emptyExportRawData,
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
