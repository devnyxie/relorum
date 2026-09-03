package main

import (
	"database/sql"
	"regexp"
	"sort"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
)

// MerchantPattern is one row of the merchant_categories lookup table -
// in-house categorization instead of a third-party enrichment vendor (see
// server/db/migrations/00007_merchant_categorization.sql for why).
type MerchantPattern struct {
	Pattern     string
	Category    string
	CleanName   sql.NullString
	Priority    int
	CreditDebit sql.NullString
	WholeWord   bool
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
// the frontend never needs to clean anything up itself.
func categorize(patterns []MerchantPattern, counterparty, description, creditDebit string) (category string, cleanName *string) {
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
	return category, cleanName
}

// recategorizeAll re-applies categorization to every transaction already
// stored for a user, using only already-stored data - no Enable Banking
// calls, so it's free to run any time, including right after a
// merchant_categories_seed.go deploy (syncBank's upsert alone can't
// retroactively fix rows outside its fetch window).
func (a *App) recategorizeAll(userID uuid.UUID) (int, error) {
	patterns := loadMerchantPatterns()

	rows, err := a.DB.Query(
		`SELECT t.id, COALESCE(t.counterparty_name, ''), COALESCE(t.description, ''), t.credit_debit
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 WHERE bc.user_id = $1 AND t.category_manual = false`,
		userID,
	)
	if err != nil {
		return 0, err
	}
	type row struct {
		id                     uuid.UUID
		counterparty, desc, cd string
	}
	var toUpdate []row
	for rows.Next() {
		var r row
		if err := rows.Scan(&r.id, &r.counterparty, &r.desc, &r.cd); err != nil {
			continue
		}
		toUpdate = append(toUpdate, r)
	}
	rows.Close()

	count := 0
	for _, r := range toUpdate {
		category, cleanName := categorize(patterns, r.counterparty, r.desc, r.cd)
		_, err := a.DB.Exec(
			`UPDATE bank_transactions SET category=$1,
			 clean_merchant_name = CASE WHEN clean_merchant_name_manual THEN clean_merchant_name ELSE $2 END
			 WHERE id=$3`,
			category, cleanName, r.id,
		)
		if err != nil {
			continue
		}
		count++
	}
	return count, nil
}
