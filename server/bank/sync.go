package bank

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/devnyxie/relorum/balance"
	"github.com/devnyxie/relorum/fx"
	"github.com/devnyxie/relorum/items"
	"github.com/devnyxie/relorum/merchants"
	"github.com/devnyxie/relorum/user"
	"github.com/google/uuid"
)

// RecentTransactionsDays bounds how far back a *first* sync looks. Later
// syncs use last_synced_at instead (see syncAccounts).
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
// can be started right now. lastStarted is the latest run's start.
func syncCooldownStatus(lastStarted sql.NullTime, hasUnsyncedAccount bool) *time.Time {
	if os.Getenv("DISABLE_BANK_SYNC_COOLDOWN") == "true" || hasUnsyncedAccount || !lastStarted.Valid {
		return nil
	}
	next := lastStarted.Time.Add(syncCooldown)
	if !time.Now().Before(next) {
		return nil
	}
	return &next
}

type syncCounts struct {
	NewTransactions int
	Recategorized   int
}

// syncFailure mirrors the bank_sync_failure enum.
type syncFailure string

const (
	failureRateLimited     syncFailure = "rate_limited"
	failureBankUnreachable syncFailure = "bank_unreachable"
	failureInternal        syncFailure = "internal"
)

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

// syncAccounts fetches recent transactions and balances for every account
// under one of the user's active bank connections and stores them. A non-empty
// failure says why the sync didn't fully succeed; counts cover whatever was
// stored before it.
func (s *Service) syncAccounts(userID, connID uuid.UUID) (counts syncCounts, failure syncFailure) {
	rows, err := s.DB.Query(
		`SELECT ba.id, ba.account_uid, ba.last_synced_at FROM accounts ba
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND bc.id = $2 AND bc.status = 'active'`,
		userID, connID,
	)
	if err != nil {
		log.Println("Error querying bank accounts to sync:", err)
		return counts, failureInternal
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

	fullWindowStart := time.Now().AddDate(0, 0, -RecentTransactionsDays)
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
			if err := fx.RegisterCurrencies(context.Background(), s.DB, transactionCurrencies(txs)...); err != nil {
				log.Println("Error registering currencies:", err)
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
					   category = CASE WHEN bank_transactions.category_manual THEN bank_transactions.category ELSE EXCLUDED.category END,
					   category_generic = CASE WHEN bank_transactions.category_manual THEN bank_transactions.category_generic ELSE EXCLUDED.category_generic END,
					   clean_merchant_name = CASE WHEN bank_transactions.clean_merchant_name_manual THEN bank_transactions.clean_merchant_name ELSE EXCLUDED.clean_merchant_name END,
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
					counts.NewTransactions++
				} else if oldCategory.Valid && oldCategory.String != persistedCategory {
					// persistedCategory (not the freshly computed variable) -
					// a manual override's write is clamped back by a DB
					// trigger, so comparing against what actually landed
					// avoids reporting a blocked "recategorization".
					counts.Recategorized++
				}
				if !existingSeriesID.Valid {
					if bookingDate, perr := time.Parse("2006-01-02", t.BookingDate); perr == nil {
						if attachErr := s.Payments.AttachTransactionToSeries(actualID, userID, fp, t.TransactionAmount.Currency, t.CreditDebitIndicator, amount, bookingDate, creditorIBAN, merchantID); attachErr != nil {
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
			codes := make([]string, len(balances))
			for i, b := range balances {
				codes[i] = b.BalanceAmount.Currency
			}
			if err := fx.RegisterCurrencies(context.Background(), s.DB, codes...); err != nil {
				log.Println("Error registering currencies:", err)
			}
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
			if _, err := s.DB.Exec("UPDATE accounts SET last_synced_at=$1 WHERE id=$2", time.Now().UTC(), acc.id); err != nil {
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
	if err := items.ApplyRules(s.DB, userID, user.Today(s.DB, userID)); err != nil {
		log.Println("Error giving new charges to items after sync:", err)
	}

	switch {
	case rateLimited:
		return counts, failureRateLimited
	case anyFailed:
		return counts, failureBankUnreachable
	}
	return counts, ""
}
