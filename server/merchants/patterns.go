// Package merchants is the leaf categorization domain: pure pattern-
// matching against a hand-maintained merchant list, with no dependency on
// any other domain package. server/fsq builds its Places-lookup fallback on
// top of this package's Categorize/Uncategorized; server/payments and
// server/expenses both need Uncategorized/AllowedEditCategories too.
package merchants

import (
	"database/sql"
	"regexp"
	"sort"
	"strings"
	"unicode"
	"unicode/utf8"
)

// MerchantPattern is one row of the merchant-pattern lookup - in-house
// categorization instead of a third-party enrichment vendor, seeded from
// this package's seed.go rather than a DB table (see that file's doc
// comment for why).
type MerchantPattern struct {
	Pattern     string
	Category    string
	CleanName   sql.NullString
	Priority    int
	CreditDebit sql.NullString
	WholeWord   bool
	Generic     bool // see SeedMerchantPattern.Generic in seed.go
}

// LoadMerchantPatterns builds the pattern list from merchantCategorySeed -
// an in-memory slice, so this can't fail and never touches the DB. Sorted
// so the first match wins: explicit priority overrides, then the longest
// (most specific) pattern wins over a shorter, more generic one.
func LoadMerchantPatterns() []MerchantPattern {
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

const Uncategorized = "Uncategorized"

// AllowedEditCategories mirrors EDITABLE_CATEGORIES in expenses-app.tsx -
// keep the two lists in sync. Lives here (rather than in expenses, its
// original home) because both server/payments and server/expenses need it,
// and payments must not depend on expenses.
var AllowedEditCategories = map[string]bool{
	"Groceries": true, "Dining": true, "Transport": true, "Shopping": true,
	"Bills & Subscriptions": true, "Income": true, "Services": true,
	"Health": true, "Entertainment": true, "Transfer": true,
}

// streetSuffixRe strips the trailing street-address fragment Polish
// domestic (Elixir) interbank messages glue onto a counterparty name
// (e.g. "TATIANA AFANASYEVA UL. DZIECI" -> "TATIANA AFANASYEVA").
var streetSuffixRe = regexp.MustCompile(`(?i),?\s*\bul\.?\b.*$`)

func StripStreetSuffix(name string) string {
	return strings.TrimSpace(streetSuffixRe.ReplaceAllString(name, ""))
}

// isWordBoundary reports whether r is a valid edge for a whole-word
// match - broader than whitespace, since "." in "CAKE.JP" must still
// count as a boundary but another letter/digit (as in "CHEESECAKE") must not.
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

// Categorize matches counterparty+description (uppercased, concatenated -
// some patterns only appear in one field or the other) against the loaded
// patterns, falling back to "Uncategorized" rather than blank so coverage
// gaps stay visible. cleanName falls back to a cleaned-up raw name when
// no pattern supplies one. generic reports whether the matched pattern is
// a known aggregator/opaque-rail placeholder (see MerchantPattern.Generic).
func Categorize(patterns []MerchantPattern, counterparty, description, creditDebit string) (category string, cleanName *string, generic bool) {
	haystack := strings.ToUpper(counterparty + " " + description)
	category = Uncategorized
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
			fallback := toDisplayCase(StripStreetSuffix(source))
			cleanName = &fallback
		}
	}
	return category, cleanName, generic
}

// refFragmentRe/longDigitRunRe strip non-identity-bearing per-transaction
// noise: an explicit "ref:"/"id:"/"BPID:" tag (values change every month
// for the same real biller), and bare long digit runs (order/account
// numbers) with the same shape but no label.
var refFragmentRe = regexp.MustCompile(`(?i)\b(?:ref|id|bpid)\s*:\s*\S+`)
var longDigitRunRe = regexp.MustCompile(`\b\d{6,}\b`)

// Fingerprint computes the per-user recurring-payment identity key used
// by payment_series clustering (see server/payments) - a separate
// concern from Categorize()'s category/cleanName, which are what a human
// sees. Same source as cleanName's fallback (counterparty, else
// description), normalized further: uppercased, street suffix and
// reference/ID noise stripped. Computed once at sync time and never
// recomputed, so a user's own renaming never perturbs clustering identity.
func Fingerprint(counterparty, description string) string {
	source := strings.TrimSpace(counterparty)
	if source == "" {
		source = strings.TrimSpace(description)
	}
	if source == "" {
		return ""
	}
	source = strings.ToUpper(source)
	source = StripStreetSuffix(source)
	source = refFragmentRe.ReplaceAllString(source, "")
	source = longDigitRunRe.ReplaceAllString(source, "")
	return strings.Join(strings.Fields(source), " ")
}
