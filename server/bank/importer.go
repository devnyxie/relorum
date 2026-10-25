package bank

import (
	"context"
	"database/sql"
	"log"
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

// ImportTransactions inserts/upserts a batch of already-fetched Transaction
// values for one account - the same amount-parsing, categorization, and
// payment-series-attachment logic SyncBank runs per page from a live Enable
// Banking fetch (bank.go's per-transaction loop), factored out so any other
// caller with a []Transaction in hand (the dev seeder, an export replay)
// gets the exact same behavior instead of re-implementing it. Returns the
// count of newly-inserted rows.
func (s *Service) ImportTransactions(userID, accountID uuid.UUID, txs []Transaction) (newCount int, err error) {
	patterns := merchants.LoadMerchantPatterns()

	var country string
	if err := s.DB.QueryRow(`SELECT country FROM users WHERE id=$1`, userID).Scan(&country); err != nil {
		return 0, err
	}

	if err := fx.RegisterCurrencies(context.Background(), s.DB, transactionCurrencies(txs)...); err != nil {
		return 0, err
	}
	touched := touchedDays{}
	for _, t := range txs {
		// transaction_amount.amount is always a positive string; sign comes
		// only from credit_debit_indicator. The account holder is the
		// creditor on CRDT and the debtor on DBIT, so pick whichever side is
		// the *other* party.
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
		amount, perr := strconv.ParseFloat(t.TransactionAmount.Amount, 64)
		if perr != nil {
			continue
		}
		txID, uerr := uuid.NewRandom()
		if uerr != nil {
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
			if v, verr := strconv.ParseFloat(t.BalanceAfterTransaction.Amount, 64); verr == nil {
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
				log.Println("Error resolving FSQ-sourced merchant during import:", merchErr)
			} else {
				merchantID = uuid.NullUUID{UUID: id, Valid: true}
			}
		}

		var actualID uuid.UUID
		var existingSeriesID uuid.NullUUID
		var inserted bool
		err = s.DB.QueryRow(
			`INSERT INTO bank_transactions
			 (id, account_id, external_id, booking_date, amount, currency, credit_debit, counterparty_name, description, created_at,
			  status, transaction_id, balance_after_amount, balance_after_currency, debtor_iban, creditor_iban,
			  category, clean_merchant_name, merchant_category_code, fingerprint, category_generic, merchant_id)
			 VALUES ($1, $2, $3, NULLIF($4, '')::date, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, NULLIF($19, ''), $20, $21, $22)
			 ON CONFLICT (account_id, external_id) DO NOTHING
			 RETURNING id, series_id, true`,
			txID, accountID, transactionExternalID(t), t.BookingDate, amount,
			t.TransactionAmount.Currency, t.CreditDebitIndicator, counterparty,
			description, time.Now().UTC(),
			t.Status, t.TransactionID, balanceAmount, balanceCurrency, debtorIBAN, creditorIBAN,
			category, cleanName, t.MerchantCategoryCode, fp, generic, merchantID,
		).Scan(&actualID, &existingSeriesID, &inserted)
		if err == sql.ErrNoRows {
			// Already present (ON CONFLICT DO NOTHING with no RETURNING row) -
			// nothing to attach, move on.
			err = nil
			continue
		}
		if err != nil {
			log.Println("Error importing transaction:", err)
			continue
		}
		newCount++
		touched.add(t.BookingDate)

		if !existingSeriesID.Valid {
			if bookingDate, perr := time.Parse("2006-01-02", t.BookingDate); perr == nil {
				if attachErr := s.Payments.AttachTransactionToSeries(actualID, userID, fp, t.TransactionAmount.Currency, t.CreditDebitIndicator, amount, bookingDate, creditorIBAN, merchantID); attachErr != nil {
					log.Println("Error attaching transaction to payment series:", attachErr)
				}
			}
		}
	}

	if err := balance.Resequence(s.DB, accountID, touched.dates()); err != nil {
		log.Println("Error sequencing imported transactions:", err)
	}

	// Self-heals payment_series membership/stat drift - see the same call
	// in SyncBank for why this can't rely on AttachTransactionToSeries
	// alone. Best-effort: never worth failing the import over.
	if err := s.Payments.ReconcileSeries(userID); err != nil {
		log.Println("Error reconciling payment series after import:", err)
	}
	if err := items.ApplyRules(s.DB, userID, user.Today(s.DB, userID)); err != nil {
		log.Println("Error giving new charges to items after import:", err)
	}

	return newCount, nil
}

func transactionCurrencies(txs []Transaction) []string {
	codes := make([]string, len(txs))
	for i, t := range txs {
		codes[i] = t.TransactionAmount.Currency
	}
	return codes
}
