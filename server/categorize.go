package main

import (
	"database/sql"
	"log"
	"regexp"
	"sort"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
)

// MerchantPattern is one row of the merchant-pattern lookup - in-house
// categorization instead of a third-party enrichment vendor, seeded from
// server/merchant_categories_seed.go rather than a DB table (see that
// file's doc comment for why).
type MerchantPattern struct {
	Pattern     string
	Category    string
	CleanName   sql.NullString
	Priority    int
	CreditDebit sql.NullString
	WholeWord   bool
	Generic     bool // see SeedMerchantPattern.Generic in merchant_categories_seed.go
}

// loadMerchantPatterns builds the pattern list directly from
// merchantCategorySeed (server/merchant_categories_seed.go) - a plain Go
// slice, not a database table, so this can't fail and never touches the
// DB. Tens of rows, not thousands, so matching in Go against an in-memory
// slice is simpler and faster than a per-transaction SQL ILIKE anyway.
// Sorted so the first match wins: an explicit priority can override, and
// otherwise the longest (most specific) pattern wins over a shorter, more
// generic one.
func loadMerchantPatterns() []MerchantPattern {
	patterns := make([]MerchantPattern, len(merchantCategorySeed))
	for i, s := range merchantCategorySeed {
		patterns[i] = MerchantPattern{
			Pattern:     strings.ToUpper(strings.TrimSpace(s.Pattern)),
			Category:    s.Category,
			CleanName:   sql.NullString{String: s.CleanName, Valid: s.CleanName != ""},
			Priority:    s.Priority,
			CreditDebit: sql.NullString{String: s.CreditDebit, Valid: s.CreditDebit != ""},
			WholeWord:   s.WholeWord,
			Generic:     s.Generic,
		}
	}
	sort.SliceStable(patterns, func(i, j int) bool {
		if patterns[i].Priority != patterns[j].Priority {
			return patterns[i].Priority > patterns[j].Priority
		}
		return len(patterns[i].Pattern) > len(patterns[j].Pattern)
	})
	return patterns
}

const uncategorized = "Uncategorized"

// streetSuffixRe strips the trailing street-address fragment Polish
// domestic (Elixir) interbank messages glue onto a counterparty name (see
// stripStreetSuffix) - e.g. "TATIANA AFANASYEVA UL. DZIECI" -> "TATIANA
// AFANASYEVA". Ported from the frontend's lib/bank-api.ts (now removed
// there) so it can run once at categorization time instead of on every
// render, and so it never runs over a user's own manually-typed title.
var streetSuffixRe = regexp.MustCompile(`(?i),?\s*\bul\.?\b.*$`)

func stripStreetSuffix(name string) string {
	return strings.TrimSpace(streetSuffixRe.ReplaceAllString(name, ""))
}

// toDisplayCase Title-Cases a name only if it's fully uppercase (anything
// already mixed-case passes through untouched) - bank-sourced counterparty
// names routinely arrive ALL CAPS. Rune-based (not byte-indexed) so it
// doesn't mangle a non-ASCII first letter.
// isWordBoundary reports whether r is not a letter/digit - i.e. a valid
// edge for a whole-word match. Deliberately broader than whitespace: "." in
// "CAKE.JP" or "-" in "CAKE-SHOP" must still count as a boundary, only
// another letter/digit (as in "CHEESECAKE") should not.
func isWordBoundary(r rune) bool {
	return !unicode.IsLetter(r) && !unicode.IsDigit(r)
}

// containsWholeWord reports whether pattern occurs in haystack with a word
// boundary (or string edge) on both sides of the match.
func containsWholeWord(haystack, pattern string) bool {
	for start := 0; ; {
		idx := strings.Index(haystack[start:], pattern)
		if idx == -1 {
			return false
		}
		idx += start
		end := idx + len(pattern)
		before, _ := utf8.DecodeLastRuneInString(haystack[:idx])
		after, _ := utf8.DecodeRuneInString(haystack[end:])
		leftOK := idx == 0 || isWordBoundary(before)
		rightOK := end == len(haystack) || isWordBoundary(after)
		if leftOK && rightOK {
			return true
		}
		start = idx + 1
	}
}

func toDisplayCase(name string) string {
	if name != strings.ToUpper(name) || name == strings.ToLower(name) {
		return name
	}
	words := strings.Split(name, " ")
	for i, w := range words {
		runes := []rune(w)
		if len(runes) == 0 {
			continue
		}
		words[i] = string(runes[0]) + strings.ToLower(string(runes[1:]))
	}
	return strings.Join(words, " ")
}

// categorize matches counterparty+description (uppercased, concatenated -
// some patterns only ever appear in one field or the other) against the
// loaded patterns. Falls back to "Uncategorized" rather than leaving the
// field blank, so coverage gaps are visible instead of hidden. Whenever no
// pattern supplies a clean_name, cleanName falls back to a cleaned-up
// version of the raw counterparty/description instead of staying nil, so
// the frontend never needs to clean anything up itself. generic reports
// whether the matched pattern (if any) is a known aggregator/opaque-rail
// placeholder (see MerchantPattern.Generic) - false whenever nothing
// matched, same as an Uncategorized transaction.
func categorize(patterns []MerchantPattern, counterparty, description, creditDebit string) (category string, cleanName *string, generic bool) {
	haystack := strings.ToUpper(counterparty + " " + description)
	category = uncategorized
	for _, p := range patterns {
		if p.CreditDebit.Valid && p.CreditDebit.String != creditDebit {
			continue
		}
		matched := false
		if p.WholeWord {
			matched = containsWholeWord(haystack, p.Pattern)
		} else {
			matched = strings.Contains(haystack, p.Pattern)
		}
		if matched {
			category = p.Category
			generic = p.Generic
			if p.CleanName.Valid {
				name := p.CleanName.String
				cleanName = &name
			}
			break
		}
	}
	if cleanName == nil {
		source := strings.TrimSpace(counterparty)
		if source == "" {
			source = strings.TrimSpace(description)
		}
		if source != "" {
			fallback := toDisplayCase(stripStreetSuffix(source))
			cleanName = &fallback
		}
	}
	return category, cleanName, generic
}

// refFragmentRe/longDigitRunRe strip the two flavors of per-transaction
// noise payment-categorization-limits.md catalogued as non-identity-
// bearing: an explicit "ref:"/"id:"/"BPID:" tag plus its value (BLIK
// purchase refs, Autopay BPID codes - confirmed to change every month
// for the same real biller, so they can never be part of a stable
// identity key), and bare long digit runs (order/account numbers) that
// show the same pattern without an explicit label.
var refFragmentRe = regexp.MustCompile(`(?i)\b(?:ref|id|bpid)\s*:\s*\S+`)
var longDigitRunRe = regexp.MustCompile(`\b\d{6,}\b`)

// fingerprint computes the per-user recurring-payment identity key used
// by the payment_series clustering pass (see server/payment_series.go
// and docs/ideas/pattern-recognizer.md) - deliberately a separate
// concern from categorize()'s category/cleanName: those are what a human
// sees, this is what the system uses to decide "same payee as before".
// Same source-selection as categorize()'s cleanName fallback
// (counterparty_name, else description) so the two stay comparable, but
// normalized further: uppercased, street-address suffix and reference/ID
// noise stripped, whitespace collapsed. Computed once at sync time and
// stored on bank_transactions.fingerprint - never recomputed against a
// transaction's later-edited display fields, so a user's own renaming
// never perturbs clustering identity.
func fingerprint(counterparty, description string) string {
	source := strings.TrimSpace(counterparty)
	if source == "" {
		source = strings.TrimSpace(description)
	}
	if source == "" {
		return ""
	}
	source = strings.ToUpper(source)
	source = stripStreetSuffix(source)
	source = refFragmentRe.ReplaceAllString(source, "")
	source = longDigitRunRe.ReplaceAllString(source, "")
	return strings.Join(strings.Fields(source), " ")
}

// recategorizeAll re-applies categorization to every transaction already
// stored for a user, using only already-stored data - no Enable Banking
// calls, so it's free to run any time, including right after a
// merchant_categories_seed.go deploy (syncBank's upsert alone can't
// retroactively fix rows outside its fetch window). Doubles as the
// one-time backfill path for two things syncBank now also does for
// transactions synced going forward: computing fingerprint/
// category_generic, and running payment_series clustering (see
// server/payment_series.go) - a transaction synced before this feature
// existed would otherwise never get either. Ordered by booking_date so
// historical rows feed the incremental clustering pass in the same
// chronological order a fresh sync would have produced.
//
// Returns the number of transactions whose category actually changed,
// not the number written - every non-manual row gets a fresh UPDATE
// every run (fingerprint/category_generic/payment_series backfill still
// needs to happen for all of them), but the vast majority already have
// the right category, so counting every write made "Re-categorized 294
// transactions" a meaningless number dominated by no-ops.
func (a *App) recategorizeAll(userID uuid.UUID) (int, error) {
	patterns := loadMerchantPatterns()

	rows, err := a.DB.Query(
		`SELECT t.id, t.category, COALESCE(t.counterparty_name, ''), COALESCE(t.description, ''), t.credit_debit,
		        t.booking_date, t.amount, t.currency, t.creditor_iban, t.series_id
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND t.category_manual = false
		 ORDER BY t.booking_date ASC NULLS LAST`,
		userID,
	)
	if err != nil {
		return 0, err
	}
	type row struct {
		id           uuid.UUID
		oldCategory  string
		counterparty string
		desc         string
		cd           string
		bookingDate  sql.NullTime
		amount       float64
		currency     string
		creditorIBAN sql.NullString
		seriesID     uuid.NullUUID
	}
	var toUpdate []row
	for rows.Next() {
		var r row
		if err := rows.Scan(&r.id, &r.oldCategory, &r.counterparty, &r.desc, &r.cd, &r.bookingDate, &r.amount, &r.currency, &r.creditorIBAN, &r.seriesID); err != nil {
			continue
		}
		toUpdate = append(toUpdate, r)
	}
	rows.Close()

	changedCount := 0
	for _, r := range toUpdate {
		category, cleanName, generic := a.categorizeWithFallback(patterns, r.counterparty, r.desc, r.cd)
		fp := fingerprint(r.counterparty, r.desc)
		// clean_merchant_name is written unconditionally here (even for a row
		// with clean_merchant_name_manual=true) - the DB-level
		// preserve_manual_transaction_overrides trigger (see
		// server/db/migrations/00005_bank_sync.sql) clamps it back to the
		// existing manual value, so every write site doesn't need its own
		// copy of that rule.
		_, err := a.DB.Exec(
			`UPDATE bank_transactions SET category=$1, category_generic=$2, fingerprint=$3, clean_merchant_name=$4
			 WHERE id=$5`,
			category, generic, fp, cleanName, r.id,
		)
		if err == nil && !r.seriesID.Valid && r.bookingDate.Valid {
			var creditorIBAN *string
			if r.creditorIBAN.Valid {
				creditorIBAN = &r.creditorIBAN.String
			}
			categoryEligible := category == uncategorized || generic
			if attachErr := a.attachTransactionToSeries(r.id, userID, fp, r.currency, r.cd, r.amount, r.bookingDate.Time, creditorIBAN, categoryEligible); attachErr != nil {
				log.Println("Error attaching transaction to payment series during recategorize:", attachErr)
			}
		}
		if err != nil {
			continue
		}
		if category != r.oldCategory {
			changedCount++
		}
	}
	return changedCount, nil
}
