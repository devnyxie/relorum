package fsq

import (
	"regexp"
	"strings"

	"github.com/devnyxie/relorum/merchants"
)

// aggregatorCounterparties lists billing aggregators where the
// description's trailing "city" token is the aggregator's own billing
// entity location, not the real sub-merchant's - a Places lookup there
// would resolve to a real, wrong business (e.g. "Google Play Apps
// Dublin", Dublin being Google's EU billing entity). Grow only from a
// confirmed real case, never speculatively.
var aggregatorCounterparties = map[string]bool{
	"GOOGLE PLAY APPS": true,
}

// cardTransactionMarker is the ASCII-stable suffix Enable Banking's
// card-purchase remittance text ends with ("TRANSAKCJA KARTĄ" - real
// synced descriptions arrive with corrupted diacritics, so this matches
// the ASCII-safe prefix instead).
const cardTransactionMarker = "TRANSAKCJA KART"

// extractCity returns the trailing city token(s) from a card/POS
// transaction's description, given the counterparty name and the set of
// real fsq_places locality values. Enable Banking's counterparty_name for
// a DBIT card transaction reliably equals the clean merchant name
// embedded in description verbatim, so this locates counterparty_name
// inside description and takes what's left before the card-transaction
// marker - it doesn't need to guess where a blended name+city fragment
// splits. Also holds for foreign-currency transactions unchanged.
//
// Tries the full counterparty first, then progressively shorter word-
// prefixes (counterparty_name and the name embedded in description can be
// truncated at different lengths for the same merchant), never dropping
// below 2 words for a multi-word name so it can't degrade to one
// too-generic word.
//
// Fails closed (ok=false) rather than guessing when nothing validates
// against a real locality - consistent with this whole feature's posture:
// an unconfident extraction should leave the transaction Uncategorized,
// not risk a wrong Foursquare lookup.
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
// fsq_places localities, dropping trailing words until a match is found
// (e.g. "TK Maxx Wroclaw Magno" - "Magno" is a truncated mall name, not
// part of the city; trimming to "WROCLAW" matches). Tries the full tail
// first, so this never changes behavior when the whole tail already is
// the real city.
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
// description has a different shape from card/POS (no counterparty_name
// embedded verbatim), always starting "Zakup BLIK ...".
const blikPrefixMarker = "ZAKUP BLIK "

// blikMaxCityWords caps how many trailing words of a BLIK name+town chunk
// are tried as the city - 2, to allow a real two-word Polish city name
// without mistaking a longer merchant-name tail for one.
const blikMaxCityWords = 2

// extractBlikCity parses a BLIK payment's description, which has no
// counterparty_name-in-description anchor to search for (BLIK's own
// counterparty_name is itself often truncated mid-address). Works purely
// off structure: "Zakup BLIK <name+town>[, <street address>] ref:...".
// Splits on a comma when present, else on merchants.StripStreetSuffix's
// "ul." marker; fails closed (ok=false) when neither address-boundary
// signal is present, since there's no reliable way to tell where the
// merchant name ends.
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

// refundLabelMarker is the ASCII-stable substring of a card-refund's
// "Zwrot Płatności Kartą" label - diacritic-free, unlike the rest of the
// phrase, so no corruption-tolerant matching is needed.
const refundLabelMarker = "ZWROT"

// refundAmountRe matches the "<amount> <currency>" fragment Enable
// Banking glues between a refund's "Zwrot Płatności Kartą" label and the
// merchant name+city chunk (confirmed real case: "... Zwrot Płatności
// Kartą 60.00 Pln Pepco 1839 Wroclaw 12 Wroclaw Transakcja Kartą"). ASCII-
// only, so unaffected by diacritic corruption elsewhere in the string.
var refundAmountRe = regexp.MustCompile(`\d+[.,]\d{2}\s+[A-Z]{3}\b`)

// extractRefundCity handles a card-refund transaction's description. It
// has the same trailing "<name> <city...> TRANSAKCJA KARTĄ" shape as a
// regular card purchase, but with a "Zwrot Płatności Kartą <amount>
// <currency>" label glued in front of the name - breaking extractCity's
// assumption that counterparty_name is the merchant sitting right after
// any such preamble (a refund's counterparty_name can instead be the card
// scheme or acquirer, not the merchant that issued it). Works purely off
// structure, same posture as extractBlikCity: find the refund label, skip
// past the amount+currency that follows it, and treat what's left before
// the card marker as a "<name> <city>" chunk.
func extractRefundCity(description string, knownLocalities map[string]bool) (name, city string, ok bool) {
	desc := strings.ToUpper(normalizeWhitespace(description))
	labelIdx := strings.Index(desc, refundLabelMarker)
	if labelIdx == -1 {
		return "", "", false
	}
	markerIdx := strings.Index(desc, cardTransactionMarker)
	if markerIdx == -1 || markerIdx <= labelIdx {
		return "", "", false
	}

	loc := refundAmountRe.FindStringIndex(desc[labelIdx:markerIdx])
	if loc == nil {
		return "", "", false
	}
	chunk := strings.TrimSpace(desc[labelIdx+loc[1] : markerIdx])
	if chunk == "" {
		return "", "", false
	}

	return trimSuffixToKnownLocality(chunk, knownLocalities, blikMaxCityWords)
}

// trimSuffixToKnownLocality splits a "<name> <town>" chunk by trying the
// last 1..maxCityWords words as the town, validating each against real
// fsq_places localities - longest candidate first, so a genuine two-word
// city name is preferred. At least one word must remain for name.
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
