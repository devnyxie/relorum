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
	Pattern      string
	Category     string
	CleanName    sql.NullString
	Priority     int
	CreditDebit  sql.NullString
	WholeWord    bool
	Generic      bool // see SeedMerchantPattern.Generic in seed.go
	CategoryWord bool // see SeedMerchantPattern.CategoryWord in seed.go
}

// LoadMerchantPatterns builds the pattern list from merchantCategorySeed -
// an in-memory slice, so this can't fail and never touches the DB. Sorted
// so the first match wins: explicit priority overrides, then the longest
// (most specific) pattern wins over a shorter, more generic one.
func LoadMerchantPatterns() []MerchantPattern {
	patterns := make([]MerchantPattern, len(merchantCategorySeed))
	for i, s := range merchantCategorySeed {
		patterns[i] = MerchantPattern{
			Pattern:      MatchText(s.Pattern),
			Category:     s.Category,
			CleanName:    sql.NullString{String: s.CleanName, Valid: s.CleanName != ""},
			Priority:     s.Priority,
			CreditDebit:  sql.NullString{String: s.CreditDebit, Valid: s.CreditDebit != ""},
			WholeWord:    s.WholeWord,
			Generic:      s.Generic,
			CategoryWord: s.CategoryWord,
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

// EligibleMerchantPatterns returns the subset of LoadMerchantPatterns()
// that identifies one specific real merchant - the same test Fingerprint
// applies internally (!CategoryWord && CleanName.Valid). Sole source
// payments.SyncMerchantCatalog projects into the merchants table; a
// CategoryWord pattern (a dictionary word matching many unrelated
// businesses, e.g. "APTEKA") must never appear here, see that field's doc
// comment on SeedMerchantPattern.
func EligibleMerchantPatterns() []MerchantPattern {
	patterns := LoadMerchantPatterns()
	eligible := make([]MerchantPattern, 0, len(patterns))
	for _, p := range patterns {
		if !p.CategoryWord && p.CleanName.Valid {
			eligible = append(eligible, p)
		}
	}
	return eligible
}

const Uncategorized = "Uncategorized"

// AllowedEditCategories mirrors EDITABLE_CATEGORIES in lib/expense-categories.ts -
// keep the two lists in sync. Lives here (rather than in expenses, its
// original home) because both server/payments and server/expenses need it,
// and payments must not depend on expenses.
var AllowedEditCategories = map[string]bool{
	"Groceries": true, "Dining": true, "Transport": true, "Shopping": true,
	"Bills": true, "Subscriptions": true, "Gifts & Donations": true,
	"Income": true, "Services": true, "Health": true, "Entertainment": true,
	"Debt & Loans": true, "Transfer": true, "Cash": true, "Other": true,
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

// matchPattern is the one place raw counterparty+description text gets
// matched against the pattern list - both Categorize (what a human sees)
// and Fingerprint (the recurring-clustering identity) are thin callers of
// this, so a transaction can never have the two disagree about which
// merchant it matched.
// MatchText is the form patterns and bank text are compared in. Card rails
// write the same payee as "UBER *EATS", "UBER   *EATS" or "UBER * EATS",
// so asterisks count as spaces and runs of spaces as one.
func MatchText(s string) string {
	return strings.Join(strings.Fields(strings.ToUpper(strings.ReplaceAll(s, "*", " "))), " ")
}

func matchPattern(patterns []MerchantPattern, counterparty, description, creditDebit string) *MerchantPattern {
	haystack := MatchText(counterparty + " " + description)
	for i := range patterns {
		p := &patterns[i]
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
			return p
		}
	}
	return nil
}

// Categorize matches counterparty+description against the loaded patterns
// (see matchPattern), falling back to "Uncategorized" rather than blank so
// coverage gaps stay visible. cleanName falls back to a cleaned-up raw name
// when no pattern supplies one. generic reports whether the matched
// pattern is a known aggregator/opaque-rail placeholder (see
// MerchantPattern.Generic).
func Categorize(patterns []MerchantPattern, counterparty, description, creditDebit string) (category string, cleanName *string, generic bool) {
	category = Uncategorized
	if p := matchPattern(patterns, counterparty, description, creditDebit); p != nil {
		category = p.Category
		generic = p.Generic
		if p.CleanName.Valid {
			name := p.CleanName.String
			cleanName = &name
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

// HasSpecificMerchantPattern reports whether the matched pattern (if any)
// identifies one specific real merchant, rather than a category word/kind
// of merchant (see MerchantPattern.CategoryWord) or no match at all - the
// exact same identity test Fingerprint applies internally
// (!CategoryWord && CleanName.Valid). False means Categorize() already
// assigned a category (possibly a real one, e.g. "Dining" from the bare
// "FOOD" keyword) but no specific merchant identity is actually resolved
// yet - callers that can resolve identity another way (e.g. fsq.Service's
// Places fallback) should still get a chance even though category is
// already non-Uncategorized.
func HasSpecificMerchantPattern(patterns []MerchantPattern, counterparty, description, creditDebit string) bool {
	p := matchPattern(patterns, counterparty, description, creditDebit)
	return p != nil && !p.CategoryWord && p.CleanName.Valid
}

// refFragmentRe/longDigitRunRe strip non-identity-bearing per-transaction
// noise from raw text: an explicit "ref:"/"id:"/"BPID:" tag (values change
// every month for the same real biller), and bare long digit runs
// (order/account numbers) with the same shape but no label. Only reached
// when no seed pattern matched at all (see Fingerprint) - once a specific
// merchant is identified, its own Pattern is a far more reliable identity
// than re-parsing the noisy raw text a second time (a per-transaction
// reference token glued onto a name, e.g. "Spotify P43699A3E8", or a
// stray digit in an address, both survived this stripping and fragmented
// what should have been one recurring series into several).
var refFragmentRe = regexp.MustCompile(`(?i)\b(?:ref|id|bpid)\s*:\s*\S+`)
var longDigitRunRe = regexp.MustCompile(`\b\d{6,}\b`)

// Fingerprint computes the per-user recurring-payment identity key used by
// payment_series clustering (see server/payments) - a separate concern
// from Categorize()'s category/cleanName, which are what a human sees, but
// sharing the same underlying match (see matchPattern) so the two can
// never key off different merchants. When a specific pattern matches -
// one that names a single real payee, not a category word (see
// MerchantPattern.CategoryWord), and with an actual CleanName to show for
// it (a pattern with none is, in practice, always a category word too -
// Categorize() falls back to the raw name per-transaction for exactly the
// same reason) - its own Pattern string *is* the fingerprint: stable and
// already normalized, unlike the raw text a per-transaction reference or
// address quirk can perturb. Anything else (a CategoryWord match - many
// different real vendors share the pattern, e.g. "APTEKA" matching
// several unrelated pharmacies - or an unresolved transaction with no
// pattern match at all) falls back to fingerprinting the stripped raw
// text instead, same as before this existed - the pattern alone isn't a
// stable per-payee identity for either case. Computed once at sync time
// and never recomputed for an already-clustered transaction, so a user's
// own renaming never perturbs clustering identity.
func Fingerprint(patterns []MerchantPattern, counterparty, description, creditDebit string) string {
	if p := matchPattern(patterns, counterparty, description, creditDebit); p != nil && !p.CategoryWord && p.CleanName.Valid {
		return p.Pattern
	}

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

// recurringEligibleCategories are categories where repeating is the norm -
// subscriptions and fixed bills - as opposed to day-to-day variable spend
// (Groceries, Dining, Transport, Shopping) that can happen to cluster by
// coincidence but isn't a "recurring payment" worth surfacing.
var recurringEligibleCategories = map[string]bool{
	"Bills":         true,
	"Subscriptions": true,
	"Entertainment": true,
	"Health":        true,
	"Services":      true,
	// Loan installments, and rent or standing orders paid by transfer.
	"Debt & Loans": true,
	"Transfer":     true,
}

// RecurringEligible reports whether a transaction's resolved category is
// worth a payment_series suggestion (payments.Suggestions): either the
// merchant still needs a human to say what it is (Uncategorized, or a known
// aggregator that can't self-identify - see MerchantPattern.Generic), or
// it already resolved to a category where recurring is expected.
func RecurringEligible(category string, generic bool) bool {
	return category == Uncategorized || generic || recurringEligibleCategories[category]
}
