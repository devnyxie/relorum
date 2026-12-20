package fsq

import (
	"regexp"
	"strconv"
	"strings"
)

// nameVariants is an extensible list of normalization strategies tried
// against fsq_places (via bestPlaceMatch) when the primary lookupPlace
// call on a merchant's raw name finds no confident match. Add a new
// function here only from a confirmed real bank/Foursquare name mismatch,
// never speculatively.
var nameVariants = []func(name string) (variant string, ok bool){
	arabicNumeralToRomanVariant,
	stripGatewayPrefixVariant,
	stripDomainSuffixVariant,
	stripCorporateSuffixVariant,
	stripLeadingCorporateEntityVariant,
	stripLeadingStoreCodeVariant,
}

var standaloneDigitsRe = regexp.MustCompile(`\b\d{1,4}\b`)

// gatewayPrefixRe matches a leading payment-gateway routing token
// followed by "*" (e.g. "PeP*Hindus Food", "WL *STEAM PURCHASE") - the
// gateway name, not the merchant, so it's discarded.
var gatewayPrefixRe = regexp.MustCompile(`^\s*\S+\s*\*\s*`)

func stripGatewayPrefixVariant(name string) (variant string, ok bool) {
	loc := gatewayPrefixRe.FindStringIndex(name)
	if loc == nil {
		return "", false
	}
	stripped := strings.TrimSpace(name[loc[1]:])
	if stripped == "" {
		return "", false
	}
	return stripped, true
}

// domainWwwPrefixRe/domainSuffixRe strip a leading "www." and/or a trailing
// TLD from an online-purchase descriptor (e.g. "www.helios.pl",
// "rossmann.pl" once stripGatewayPrefixVariant has already removed a
// "PayU*"-style gateway token) - card-not-present transactions carry the
// merchant's bare domain, not a spelled-out business name, so without this
// the trailing ".pl" stays glued to the brand token and fails
// allQueryWordsPresent's whole-word check even at a high word_sim score.
// Small curated TLD list, grown only from a confirmed real case - same
// policy as this file's other variants.
var domainWwwPrefixRe = regexp.MustCompile(`(?i)^\s*www\.`)
var domainSuffixRe = regexp.MustCompile(`(?i)\.(pl|com)\s*$`)

func stripDomainSuffixVariant(name string) (variant string, ok bool) {
	stripped := name
	if loc := domainWwwPrefixRe.FindStringIndex(stripped); loc != nil {
		stripped = stripped[loc[1]:]
		ok = true
	}
	if loc := domainSuffixRe.FindStringIndex(stripped); loc != nil {
		stripped = stripped[:loc[0]]
		ok = true
	}
	stripped = strings.TrimSpace(stripped)
	if !ok || stripped == "" {
		return "", false
	}
	return stripped, true
}

// corporateSuffixRe matches a trailing legal form of any supported
// country ("Sp. z o.o.", "GmbH & Co. KG", "Ltd", "S.r.l.", "B.V."),
// optionally preceded by a "Retail" qualifier (part of some real
// registered entity names, e.g. "IKEA Retail Sp. z o.o", not a separate
// generic descriptor - stripped together with the suffix).
var corporateSuffixRe = regexp.MustCompile(`(?i)\s+(retail\s+)?(` +
	`sp\.?\s*z\s*o\.?\s*o\.?|s\.a\.?|` + // pl
	`gmbh(\s*&\s*co\.?\s*kg)?|ag|kg|ohg|ug|e\.\s?k\.|` + // de, at
	`ltd\.?|limited|plc|llp|` + // gb, ie
	`s\.?a\.?r\.?l\.?|s\.?a\.?s\.?|s\.?r\.?l\.?|s\.?p\.?a\.?|s\.?l\.?u?\.?|lda\.?|` + // fr, it, es, pt
	`b\.?v\.?|n\.?v\.?|` + // nl, be
	`a/?s|aps|asa|ab|oy|oyj|` + // nordics
	`s\.?r\.?o\.?|a\.?s\.?|kft\.?|zrt\.?|nyrt\.?|d\.?o\.?o\.?|d\.?d\.?|ou|sia|uab|e?ood` + // cee, baltics
	`)\s*$`)

func stripCorporateSuffixVariant(name string) (variant string, ok bool) {
	loc := corporateSuffixRe.FindStringIndex(name)
	if loc == nil {
		return "", false
	}
	stripped := strings.TrimSpace(name[:loc[0]])
	if stripped == "" {
		return "", false
	}
	return stripped, true
}

// leadingCorporateEntityRe matches a leading opaque legal-entity code
// followed by a Polish corporate suffix, before the actual retail brand
// name (confirmed real case: "JMP S.A. BIEDRONKA 111" - "JMP" is
// Biedronka's parent-company code on the bank descriptor, bearing no
// resemblance to the brand at all). Mirrors corporateSuffixRe but anchored
// at the front: that variant only strips a suffix already at the very end
// of the string, so it never fires when a real brand name still follows
// the suffix mid-string.
var leadingCorporateEntityRe = regexp.MustCompile(`(?i)^\S+\s+(sp\.?\s*z\s*o\.?\s*o\.?|s\.a\.?)\s+`)

func stripLeadingCorporateEntityVariant(name string) (variant string, ok bool) {
	loc := leadingCorporateEntityRe.FindStringIndex(name)
	if loc == nil {
		return "", false
	}
	stripped := strings.TrimSpace(name[loc[1]:])
	if stripped == "" {
		return "", false
	}
	return stripped, true
}

// arabicNumeralToRomanVariant converts the first standalone Arabic numeral
// in name to a Roman numeral (e.g. "13 IGIEL" -> "XIII IGIEL", matching
// how some businesses register their name). Only the first token, since a
// later one is more likely a store/till code; only values 1-3999.
func arabicNumeralToRomanVariant(name string) (variant string, ok bool) {
	loc := standaloneDigitsRe.FindStringIndex(name)
	if loc == nil {
		return "", false
	}
	n, err := strconv.Atoi(name[loc[0]:loc[1]])
	if err != nil || n < 1 || n > 3999 {
		return "", false
	}
	return name[:loc[0]] + intToRoman(n) + name[loc[1]:], true
}

var romanNumeralTable = []struct {
	value  int
	symbol string
}{
	{1000, "M"}, {900, "CM"}, {500, "D"}, {400, "CD"},
	{100, "C"}, {90, "XC"}, {50, "L"}, {40, "XL"},
	{10, "X"}, {9, "IX"}, {5, "V"}, {4, "IV"}, {1, "I"},
}

func intToRoman(n int) string {
	var b strings.Builder
	for _, r := range romanNumeralTable {
		for n >= r.value {
			b.WriteString(r.symbol)
			n -= r.value
		}
	}
	return b.String()
}

// cityAwareVariants mirrors nameVariants but also takes the already-
// extracted city, for strategies that need it. Applied repeatedly by
// applyCityAwareVariants since some real cases need more than one (e.g.
// "PEPCO 110652 WROCLAW 1" needs both the duplicate city and the trailing
// store code stripped before it matches).
var cityAwareVariants = []func(name, city string) (variant string, ok bool){
	stripDuplicateCitySuffixVariant,
	stripTrailingStoreCodeVariant,
}

// stripDuplicateCitySuffixVariant strips the extracted city from the end
// of the merchant name when a POS terminal label duplicates it (e.g.
// "DINGTEA WROCLAW"). Only an exact trailing match against the already-
// validated city, never a guess, so this can't misfire on an unrelated
// name that happens to contain a city-like word.
func stripDuplicateCitySuffixVariant(name, city string) (variant string, ok bool) {
	words := strings.Fields(name)
	cityWords := strings.Fields(city)
	if len(cityWords) == 0 || len(words) <= len(cityWords) {
		return "", false
	}
	tail := strings.Join(words[len(words)-len(cityWords):], " ")
	if !strings.EqualFold(tail, city) {
		return "", false
	}
	stripped := strings.TrimSpace(strings.Join(words[:len(words)-len(cityWords)], " "))
	if stripped == "" {
		return "", false
	}
	return stripped, true
}

// trailingStoreCodeRe matches a trailing run of purely-numeric tokens
// (store/till codes, e.g. "PEPCO 110652 ... 1"), distinct from
// arabicNumeralToRomanVariant which only ever converts a leading numeral.
var trailingStoreCodeRe = regexp.MustCompile(`(\s+\d+)+\s*$`)

func stripTrailingStoreCodeVariant(name, city string) (variant string, ok bool) {
	loc := trailingStoreCodeRe.FindStringIndex(name)
	if loc == nil {
		return "", false
	}
	stripped := strings.TrimSpace(name[:loc[0]])
	if stripped == "" {
		return "", false
	}
	return stripped, true
}

// leadingStoreCodeRe mirrors trailingStoreCodeRe but anchored to the
// front (e.g. "017 SUPER-PHARM POLAND") - the opposite assumption from
// arabicNumeralToRomanVariant, which treats a leading number as part of
// the real name. Both are tried independently so whichever interpretation
// is correct for a given name gets its own chance.
var leadingStoreCodeRe = regexp.MustCompile(`^(\d+\s+)+`)

func stripLeadingStoreCodeVariant(name string) (variant string, ok bool) {
	loc := leadingStoreCodeRe.FindStringIndex(name)
	if loc == nil {
		return "", false
	}
	stripped := strings.TrimSpace(name[loc[1]:])
	if stripped == "" {
		return "", false
	}
	return stripped, true
}

// applyCityAwareVariants repeatedly applies every cityAwareVariants entry
// until a pass changes nothing - some real cases (PEPCO) need more than
// one strip. Each strip only shortens the string, so this always
// terminates; the iteration cap is a defensive backstop only.
func applyCityAwareVariants(name, city string) string {
	current := name
	for i := 0; i < 10; i++ {
		changed := false
		for _, variant := range cityAwareVariants {
			if v, ok := variant(current, city); ok && v != current {
				current = v
				changed = true
			}
		}
		if !changed {
			break
		}
	}
	return current
}

// hyphenJoin binds words joined by a hyphen into one: "FOTO - PANEK" is
// one name, and dropping either half finds an unrelated business.
var hyphenJoin = regexp.MustCompile(`\s*-\s*`)

func nameWords(name string) []string {
	return strings.Fields(hyphenJoin.ReplaceAllString(name, "-"))
}

// progressiveLeadingWordDrops is progressiveTrailingWordDrops from the
// front, for a leading word the bank adds that the place's own name lacks:
// a kind ("Klub Wedrowki" for the pub "Wędrówki") or an owning company
// ("LPP CROPP" for "Cropp"). Only tried within a known city, where a short
// leftover can't wander off to an unrelated place across the country.
func progressiveLeadingWordDrops(name string) []string {
	words := nameWords(name)
	var out []string
	for start := 1; start < len(words); start++ {
		candidate := strings.Join(words[start:], " ")
		if !hasEnoughDistinctiveLetters(candidate) {
			continue
		}
		out = append(out, candidate)
	}
	return out
}

// progressiveTrailingWordDrops returns name with its trailing word
// dropped, then the word before that too, down to one word - longest
// first. A last resort in bestPlaceMatch, tried only after every specific
// variant has had its shot, for a trailing token (store-format code, mall
// name) that doesn't fit any of them.
//
// bestPlaceMatch stops at the first candidate that satisfies
// isSatisfyingMatch rather than trying every length - a short leftover
// fragment can spuriously tie a legitimate longer match (e.g. bare
// "MEDIA" matches an unrelated business at word_sim 1.0, which would tie
// the correct "MEDIA MARKT" result under a naive "keep the max" rule).
func progressiveTrailingWordDrops(name string) []string {
	words := nameWords(name)
	var out []string
	for end := len(words) - 1; end >= 1; end-- {
		candidate := strings.Join(words[:end], " ")
		// Never generate a candidate too short/generic to trust - see
		// hasEnoughDistinctiveLetters (places_lookup.go).
		if !hasEnoughDistinctiveLetters(candidate) {
			continue
		}
		out = append(out, candidate)
	}
	return out
}
