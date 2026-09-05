package fsq

import (
	"regexp"
	"strconv"
	"strings"
)

// nameVariants is an extensible list of normalization strategies tried
// against fsq_places (via bestPlaceMatch, places_lookup.go) when the
// primary lookupPlace call on a merchant's raw name finds no confident
// match. Add a new function here for a new confirmed real mismatch pattern
// between bank descriptors and Foursquare's canonical place names - same
// discipline as aggregatorCounterparties (extract.go): grow this from a
// real, verified case (check the real word_similarity score before and
// after in a live query), never speculatively.
var nameVariants = []func(name string) (variant string, ok bool){
	arabicNumeralToRomanVariant,
	stripGatewayPrefixVariant,
	stripCorporateSuffixVariant,
	stripLeadingStoreCodeVariant,
}

var standaloneDigitsRe = regexp.MustCompile(`\b\d{1,4}\b`)

// gatewayPrefixRe matches a leading payment-gateway routing token
// followed by "*" (with or without surrounding spaces) - confirmed real
// cases: "PeP*Hindus Food" (PeP, a Polish payment gateway), "WL *STEAM
// PURCHASE", "Klarna* Allegro". The token itself (gateway name, not the
// merchant) is discarded.
var gatewayPrefixRe = regexp.MustCompile(`^\s*\S+\s*\*\s*`)

// stripGatewayPrefixVariant strips a leading "<gateway>*" token, if
// present. Confirmed real improvement: bare "Hindus Food" scores 0.667
// word_similarity against the real place "Hindus - Indian Food" (Kraków)
// vs. 0.545 for "PeP*Hindus Food" unstripped - the gateway prefix's
// trigrams measurably dilute the match even though it's short.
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

// corporateSuffixRe matches a trailing Polish corporate entity suffix,
// optionally preceded by a "Retail" business-type qualifier - confirmed
// real case: "IKEA Retail Sp. z o.o" only scores 0.26 word_similarity
// against the real "IKEA" place in Janki, and stripping just "Sp. z o.o"
// alone still leaves "IKEA Retail" at 0.417 (still well under
// fsqWordSimThreshold) - "Retail" is part of IKEA's own registered
// Polish entity name, sitting between the brand and the legal suffix,
// not a separate generic descriptor, so it's stripped together with the
// suffix rather than as its own general-purpose word list. "S.A."
// (spółka akcyjna) is the other confirmed legal-suffix form, e.g.
// "WITTCHEN S.A.". Tolerant of the "."/spacing variance already observed
// (e.g. "Sp. z o.o" without a final period). Deliberately just these
// confirmed forms, not a broader guessed list - same discipline as
// aggregatorCounterparties (extract.go): grow only from a new confirmed
// real case.
var corporateSuffixRe = regexp.MustCompile(`(?i)\s+(retail\s+)?(sp\.?\s*z\s*o\.?\s*o\.?|s\.a\.?)\s*$`)

// stripCorporateSuffixVariant strips a trailing corporate suffix, if
// present.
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

// arabicNumeralToRomanVariant converts the first standalone Arabic
// numeral token in name to a Roman numeral, if any. Confirmed real case:
// a bank card descriptor "13 IGIEL 02" scores only 0.33 word_similarity
// against the real place name "XIII Igieł" (same business - "XIII" is
// part of its registered name) - well under the match threshold - but
// "XIII IGIEL 02" scores 0.64, comfortably clearing it. Only the first
// numeric token is converted (a later one is more likely a store/till
// code, like the trailing "02" in this real example, not part of the
// business name), and only values 1-3999 (the range plain Roman numeral
// notation covers without repeating a symbol more than Postgres/word_
// similarity would reasonably still recognize) are attempted.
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
// extracted, already-validated city, for normalization strategies that
// need to know it - unlike nameVariants' pure name->name transforms.
// Tried by bestPlaceMatch (places_lookup.go) via applyCityAwareVariants,
// which applies every entry repeatedly until none of them change
// anything, since a real case needs more than one: counterparty "PEPCO
// 110652 WROCLAW 1" needs both the trailing duplicate city AND the
// trailing store-code digits stripped before it scores against the real
// "Pepco" place - the raw string returns zero rows at all (below the <%
// operator's own similarity threshold), while the fully cleaned "PEPCO"
// scores a clean 1.0.
var cityAwareVariants = []func(name, city string) (variant string, ok bool){
	stripDuplicateCitySuffixVariant,
	stripTrailingStoreCodeVariant,
}

// stripDuplicateCitySuffixVariant strips the extracted city from the end
// of the merchant name, when it's duplicated there. Confirmed real
// cases: counterparty "DINGTEA WROCLAW" (the POS terminal's own
// registered label already includes the city, separately from the city
// extracted from the description tail - "Dingtea - Bubble tea" alone
// scores 1.0, but "DINGTEA WROCLAW" returns zero rows at all), and
// "PEPCO 110652 WROCLAW 1" (same duplication, plus store-code noise -
// see stripTrailingStoreCodeVariant). Only strips an exact trailing
// match against the already-validated city, never a guessed substring,
// so this can't misfire on a business whose real name happens to
// contain an unrelated word that looks like a city.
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

// trailingStoreCodeRe matches a trailing run of purely-numeric tokens -
// confirmed real case: "PEPCO 110652 ... 1" / "PEPCO 1839 ... 12" (store
// and till codes, not part of the registered business name "Pepco").
// Deliberately trailing-only, distinguishing it from
// arabicNumeralToRomanVariant above, which only ever converts the FIRST
// numeral in a name (a leading one, confirmed to sometimes be part of
// the actual registered name, e.g. "13 Igieł" -> "XIII Igieł") - the two
// never fire on the same token.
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
// front - confirmed real case: "017 SUPER-PHARM POLAND" (real Wrocław
// pharmacy transactions), where "017" is a leading store/branch code,
// not part of the registered business name "Super-Pharm". Distinct from
// arabicNumeralToRomanVariant (which assumes a leading number IS part of
// the real name, like "13 Igieł" -> "XIII Igieł") - this one discards it
// instead. Both are tried as independent candidates (see nameVariants),
// so whichever interpretation is actually correct for a given real name
// gets its own chance without the two interfering with each other.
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
// until a full pass changes nothing - needed because real cases (PEPCO)
// require more than one strip to compose. Each strip only ever shortens
// the string, so this always terminates; the iteration cap is a defensive
// backstop against a future variant that could loop, not something any
// current real case is expected to hit.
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

// progressiveTrailingWordDrops returns name with its trailing word
// dropped, then the word before that too, and so on down to a single
// remaining word - longest (most specific) candidate first. A last-resort
// strategy in bestPlaceMatch (places_lookup.go), tried only after every
// specific variant (corporate suffix, duplicate city, digit store code)
// has already had its shot, for a trailing token that doesn't fit any of
// them and never reliably will - there's always another store-format-code
// or shopping-mall-name shape. Confirmed real cases:
// "EMPIK S.A. SCO" - "SCO" (a store-format code) sits after "S.A.", so
// the corporate-suffix strip's end-of-string anchor never fires, but
// dropping trailing words twice reaches "EMPIK" (word_sim 1.0, correct);
// "ZARA HOME MAGNOLIA 124" - after the existing digit-code strip removes
// "124", "Magnolia" (a real Wrocław shopping-mall name baked into the POS
// label, not a corporate suffix or city duplicate) remains and still
// doesn't match anything, but one more drop reaches "ZARA HOME" (word_sim
// 1.0, correct); "MEDIA MARKT P507 K.101" - "P507"/"K.101" mix letters,
// digits, and punctuation, so the digit-only store-code regex doesn't
// touch them, but two drops reach "MEDIA MARKT" (word_sim 1.0, correct).
//
// bestPlaceMatch stops at the first candidate that satisfies
// isSatisfyingMatch instead of trying every length and keeping whichever
// scores highest - confirmed necessary, not just cautious: a lone
// leftover fragment can spuriously tie a legitimate longer match at
// word_sim 1.0 against a completely unrelated business (real case: bare
// "MEDIA" alone matches "Gemini Media Electronics Sp. z o.o." at 1.0,
// which would tie the correct "MEDIA MARKT" result rather than losing to
// it under a naive "keep the global max" rule). Trying longest-first and
// stopping at the first success avoids ever reaching that fragment at
// all once a good answer is already found - the same shape as
// trimToKnownLocality/trimSuffixToKnownLocality (extract.go).
func progressiveTrailingWordDrops(name string) []string {
	words := strings.Fields(name)
	var out []string
	for end := len(words) - 1; end >= 1; end-- {
		candidate := strings.Join(words[:end], " ")
		// Never generate a candidate too short/generic to trust a
		// word_sim match from at all - confirmed real case: "JMP" (from
		// "JMP S.A. BIEDRONKA 111" dropped all the way down) matches
		// three entirely unrelated "JMP Elektronika Przemysłowa..."
		// businesses at word_sim 1.0, real local Wrocław coverage and
		// all - see hasEnoughDistinctiveLetters (places_lookup.go) for
		// the full reasoning and the country-wide case that first
		// motivated this guard.
		if !hasEnoughDistinctiveLetters(candidate) {
			continue
		}
		out = append(out, candidate)
	}
	return out
}
