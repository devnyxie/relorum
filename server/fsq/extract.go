package fsq

import (
	"strings"

	"github.com/devnyxie/jinsei-loop/merchants"
)

// aggregatorCounterparties lists billing aggregators where the
// description's trailing "city" token is the aggregator's own billing
// entity location, not the real sub-merchant/location - a Places lookup
// there would resolve to a real, wrong business. See
// docs/payment-categorization-limits.md. Confirmed present in real
// synced data (two separate "Google Play Apps Dublin" card charges,
// Dublin being Google's EU billing entity, not the actual app/
// subscription). Deliberately narrow - grow only from a confirmed real
// case, never speculatively.
var aggregatorCounterparties = map[string]bool{
	"GOOGLE PLAY APPS": true,
}

// cardTransactionMarker is the ASCII-stable suffix Enable Banking's
// card-purchase remittance text ends with. The Polish original is
// "TRANSAKCJA KARTĄ" ("card transaction"), but real synced descriptions
// arrive with corrupted diacritics (confirmed: "PŁATNOŚĆ KARTĄ" ->
// "PÅATNOÅÄ KARTÄ", "WROCŁAW" -> "WROCÅAW" - a UTF-8-decoded-as-Latin-1
// mojibake pattern somewhere upstream of bank_transactions.description,
// a separate bug from this feature). Matching on the ASCII-safe prefix
// "TRANSAKCJA KART" sidesteps depending on exactly how the trailing "Ą"
// gets mangled.
const cardTransactionMarker = "TRANSAKCJA KART"

// extractCity returns the trailing city token(s) from a card/POS
// transaction's description, given the transaction's own counterparty
// name and the set of real locality values fsq_places actually has
// (see (*Service).knownLocalities, places_lookup.go). Confirmed
// against a real captured Enable Banking export that counterparty_name
// (Enable Banking's creditor.name for a DBIT card transaction) already
// reliably equals the clean merchant name embedded in description,
// verbatim, across dozens of distinct real merchants - so this does not
// need to guess where a blended name+city fragment splits (the original
// design idea); it only needs to locate counterparty_name inside
// description and take what's left before the card-transaction marker.
// Also confirmed to hold for foreign-currency transactions unchanged
// (e.g. "...11610.00 JPY 1 JPY=0.0241 PLN CAKE JP TOKYO" - counterparty
// "CAKE JP", city "TOKYO"), so no separate amount-format-specific
// parsing is needed.
//
// Both inputs are uppercased and whitespace-normalized before comparing
// - real data has inconsistent internal spacing (e.g. "Hindus Food
// 91030" as counterparty vs. "Hindus Food      91030" inside
// description). The returned city is uppercased too, since it is only
// ever used as a lookup key against fsq_places.locality (compared
// lower-cased in the query), never displayed to a user.
//
// Deliberately fails closed (ok=false) rather than falling back to a
// word-count-split guess when no word-prefix of counterparty_name is
// found verbatim, or when nothing in the trailing tail validates
// against a real locality - consistent with this design's posture
// everywhere else: an unconfident extraction should leave the
// transaction Uncategorized, not risk a wrong Foursquare lookup.
func extractCity(counterparty, description string, knownLocalities map[string]bool) (city string, ok bool) {
	counterparty = normalizeWhitespace(counterparty)
	if counterparty == "" {
		return "", false
	}
	if aggregatorCounterparties[strings.ToUpper(counterparty)] {
		return "", false
	}

	desc := strings.ToUpper(normalizeWhitespace(description))
	markerIdx := strings.Index(desc, cardTransactionMarker)
	if markerIdx == -1 {
		return "", false // not a card/POS transaction shape
	}
	body := desc[:markerIdx]

	// counterparty_name and the name embedded in description are two
	// separate Enable Banking fields that can be truncated at different
	// lengths for the same real merchant - confirmed real case:
	// counterparty "MENS REPUBLIC SPOLKA Z" vs. description's "MENS
	// REPUBLIC SPOLKA" (no trailing "Z"), which an exact full-string
	// match can't find at all even though most of it is genuinely
	// present. Try the full counterparty first, then progressively
	// shorter word-prefixes (dropping from the end) until one is found
	// verbatim in body. minWords stops a multi-word name from ever
	// degrading to a single, too-generic word (e.g. "MENS" alone would
	// spuriously match unrelated places) - a name that started as a
	// single word (already covered by every earlier confirmed real
	// case, e.g. "IZAKAYA") is still tried as-is, since there's nothing
	// shorter to fall back to.
	words := strings.Fields(strings.ToUpper(counterparty))
	minWords := 1
	if len(words) > 1 {
		minWords = 2
	}
	for end := len(words); end >= minWords; end-- {
		candidate := strings.Join(words[:end], " ")
		nameIdx := strings.LastIndex(body, candidate)
		if nameIdx == -1 {
			continue
		}
		tail := strings.TrimSpace(body[nameIdx+len(candidate):])
		if tail == "" {
			continue
		}
		if city, ok := trimToKnownLocality(tail, knownLocalities); ok {
			return city, true
		}
	}
	return "", false
}

// trimToKnownLocality validates a candidate city tail against real
// fsq_places localities, dropping trailing words (a trailing qualifier,
// not the city itself) until a match is found. Confirmed real case: a
// bank descriptor "TK Maxx Wroclaw Magno" - "Magno" is a truncated mall
// name ("Magnolia", a real Wrocław shopping center seen elsewhere in
// this data as "PULL & BEAR CH MAGNOLI"), not part of the city - taking
// the whole tail as the city silently misses the exact-locality lookup,
// but trimming down to just "WROCLAW" (dropping "MAGNO") matches. Tries
// the full tail first, so this never changes behavior for the (common)
// case where the whole tail already is the real city.
func trimToKnownLocality(tail string, knownLocalities map[string]bool) (city string, ok bool) {
	words := strings.Fields(tail)
	for end := len(words); end >= 1; end-- {
		candidate := strings.Join(words[:end], " ")
		if knownLocalities[candidate] {
			return candidate, true
		}
	}
	return "", false
}

func normalizeWhitespace(s string) string {
	return strings.Join(strings.Fields(s), " ")
}

// blikPrefixMarker gates extractBlikCity - a BLIK transaction's
// description has a completely different shape from a card/POS one (no
// cardTransactionMarker, no counterparty_name embedded verbatim), always
// starting "Zakup BLIK ...". Confirmed against real synced Uncategorized
// data.
const blikPrefixMarker = "ZAKUP BLIK "

// blikMaxCityWords caps how many trailing words of a BLIK name+town
// chunk are tried as the city - 2, to allow a real two-word Polish city
// name (e.g. "Nowy Sącz") without letting an arbitrarily long tail of
// the merchant's own name get mistaken for one.
const blikMaxCityWords = 2

// extractBlikCity parses a BLIK payment's description, a structurally
// different shape from the card/POS one extractCity handles (no
// counterparty_name-in-description anchor to search for - Enable
// Banking's counterparty_name for a BLIK transaction is itself often
// truncated mid-address, not just mid-name, e.g. real case counterparty
// "SOFORA ANNA NAWARA Wojska" already includes a fragment of the street
// name "Wojska Polskiego" - so it can't be used as the search anchor the
// way extractCity uses it). Instead this works purely off description's
// own structure: "Zakup BLIK <name+town>[, <street address>] ref:...".
//
// Two real address-boundary signals were confirmed against real
// examples: a comma separating name+town from the street address
// ("IKEA Retail Sp. z o.o Janki, Pl.Szwedzki 3"), or (no comma present)
// the existing merchants.StripStreetSuffix's "ul." marker ("WITTCHEN
// S.A. Palmiry ul. Gdanska 60" -> "WITTCHEN S.A. Palmiry"). When neither
// signal is present, there is no reliable way to tell where the
// merchant name ends and the street address begins - confirmed real
// case "SOFORA ANNA NAWARA Wojska Polskiego 2" has no comma and the
// street "Wojska Polskiego" isn't written with "ul." at all, and "Wojska
// Polskiego" is not itself a real locality (0 rows) - a common Polish
// street name appearing across many cities, not a place to guess a
// boundary from. Deliberately fails closed (ok=false) here rather than
// guess, same posture as extractCity.
func extractBlikCity(description string, knownLocalities map[string]bool) (name, city string, ok bool) {
	desc := strings.ToUpper(normalizeWhitespace(description))
	if !strings.HasPrefix(desc, blikPrefixMarker) {
		return "", "", false
	}
	body := strings.TrimSpace(strings.TrimPrefix(desc, blikPrefixMarker))
	if idx := strings.Index(body, "REF:"); idx != -1 {
		body = strings.TrimSpace(body[:idx])
	}
	if body == "" {
		return "", "", false
	}

	var chunk string
	if idx := strings.Index(body, ","); idx != -1 {
		chunk = strings.TrimSpace(body[:idx])
	} else if stripped := merchants.StripStreetSuffix(body); stripped != body {
		chunk = stripped
	} else {
		return "", "", false
	}
	if chunk == "" {
		return "", "", false
	}

	return trimSuffixToKnownLocality(chunk, knownLocalities, blikMaxCityWords)
}

// trimSuffixToKnownLocality splits a "<name> <town>" chunk by trying the
// last 1..maxCityWords words as the town, validating each against real
// fsq_places localities (see trimToKnownLocality's doc comment for why
// this validate-don't-guess approach matters) - longest candidate tried
// first, so a genuine two-word city name is preferred over accidentally
// treating only its second word as the city. At least one word must
// remain for name, so a chunk that's entirely a locality name never
// produces an empty merchant name.
func trimSuffixToKnownLocality(chunk string, knownLocalities map[string]bool, maxCityWords int) (name, city string, ok bool) {
	words := strings.Fields(chunk)
	if len(words) < 2 {
		return "", "", false
	}
	maxLen := maxCityWords
	if maxLen > len(words)-1 {
		maxLen = len(words) - 1
	}
	for cityLen := maxLen; cityLen >= 1; cityLen-- {
		candidateCity := strings.Join(words[len(words)-cityLen:], " ")
		if knownLocalities[candidateCity] {
			return strings.Join(words[:len(words)-cityLen], " "), candidateCity, true
		}
	}
	return "", "", false
}
