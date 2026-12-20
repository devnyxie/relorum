package fsq

import (
	"regexp"
	"strings"
)

// The bank-agnostic reader below is built from the description shapes
// European banks send through PSD2 APIs, as collected by Actual Budget's
// per-bank GoCardless adapters (MIT) and Sure's label normalizer (AGPL):
//
//	creditor "SHOP NAME CITY DE"                                       (Commerzbank)
//	"CARREFOUR ST GIL BE1060 BRUXELLES Betaling met Google Pay via ..." (KBC)
//	"BEA, Betaalpas, Payee Name,PAS123, NR:123A4B, 09.12.23/15:43, CITY" (ABN AMRO)
//	"(..1234) 2025-01-02 09:32 Payee\Street 3\Tallinn\10156"            (LHV)
//	"COMPRA CON TARJETA MERCADONA VALENCIA", "CB 02/09 CARREFOUR MARKET"
//
// A shop's name comes first and its town, when there is one, follows it
// or sits in a later field. A town only counts when it is one of the
// country's known localities.

// cardMarkers are the words banks put around a card purchase, folded and
// upper-cased; longer phrases first so they win over their parts.
var cardMarkers = sortedByLength([]string{
	// en
	"CARD PAYMENT TO", "CARD PAYMENT", "CARD PURCHASE", "CONTACTLESS PAYMENT", "CONTACTLESS",
	"VISA DEBIT PURCHASE", "VISA PURCHASE", "DEBIT CARD PURCHASE", "POS PURCHASE", "CARD",
	// de, at
	"KARTENZAHLUNG", "DEBITKARTENZAHLUNG", "KREDITKARTENUMSATZ", "KAUFUMSATZ", "DEBITKARTE",
	"MAESTRO KARTENZAHLUNG", "GIROCARD", "BEZAHLUNG KARTE",
	// fr, be, lu
	"PAIEMENT PAR CARTE", "PAIEMENT CARTE", "PAIEMENT MAESTRO PAR CARTE DE DEBIT", "ACHAT CB", "FACTURE CARTE", "CARTE", "CB",
	"BETALING MET", "BANCONTACT",
	// nl
	"BEA", "BETAALPAS", "PINBETALING", "BETAALAUTOMAAT",
	// es, pt
	"COMPRA CON TARJETA", "PAGO CON TARJETA", "COMPRA TARJETA", "PAGO TARJETA", "COMPRA COM CARTAO", "COMPRA",
	// it
	"PAGAMENTO SU CIRCUITO INTERNAZIONALE", "PAGAMENTO TRAMITE POS", "PAGAMENTO POS", "PAGAMENTO CARTA",
	"ACQUISTO POS", "PAGOBANCOMAT", "PAGAMENTO PRESSO", "OPERAZIONE CARTA", "CARTA",
	// el
	"ΑΓΟΡΑ",
	// nordics, baltics
	"KORTKOP", "KORTBETALING", "KORTTIOSTO", "KORTTIMAKSU", "DANKORT", "KAARDIMAKSE", "KAARDITEHING",
	"PIRKUMS", "MOKEJIMAS KORTELE", "KORTELE",
	// cz, sk, hu, ro, hr, si, bg
	"PLATBA KARTOU", "NAKUP KARTOU", "KARTYAS VASARLAS", "VASARLAS", "PLATA CU CARDUL",
	"CUMPARARE POS", "PLACANJE KARTICOM", "KARTICNO PLACANJE", "NAKUP S KARTICO", "ПЛАЩАНЕ С КАРТА",
	// schemes and wallets
	"DEBIT MASTERCARD", "MASTERCARD", "MAESTRO", "VISA", "APPLE PAY", "GOOGLE PAY", "POS",
})

// payeeFiller is wording around a payee that is never part of its name.
var payeeFiller = map[string]bool{
	"TO": true, "AT": true, "ON": true, "VIA": true, "DU": true, "DEL": true, "DA": true, "ORA": true,
	"PRESSO": true, "OM": true, "UUR": true, "HEURES": true, "PAG": true, "N": true, "NR": true,
}

var noiseWord = regexp.MustCompile(`^(` +
	`[\d./:,\-]*\d[\d./:,\-]*` + // dates, times, amounts, postal codes, store numbers
	`|[A-Z]{1,2}-?\d{3,6}` + // BE1060, LV-1050, ZX042
	`|\d{1,2}[A-Z]{3}\d{2,4}` + // 27DEC24
	`|\d{4}-\d{2}-\d{2}T\S*` +
	`|\S*(XXX|\*\*)\S*` + // masked card numbers
	`|\(\.\.\d+\)` +
	`|(NR|REF|PAS|ARN)[:.]?\S*\d\S*` +
	`|EUR|PLN|GBP|USD|CHF|SEK|NOK|DKK|CZK|HUF|RON|BGN|ISK` +
	`)$`)

// countryCodes trail a town in card texts ("LONDON GB", "METROPOLIS ITA").
var countryCodes = func() map[string]bool {
	m := map[string]bool{}
	for _, c := range strings.Fields("AT BE BG CY CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK UK CH US " +
		"AUT BEL BGR CYP CZE DEU DNK EST ESP FIN FRA GBR GRC HRV HUN IRL ISL ITA LIE LTU LUX LVA MLT NLD NOR POL PRT ROU SWE SVN SVK CHE USA") {
		m[c] = true
	}
	return m
}()

var fieldSeparators = regexp.MustCompile(`[|,;\\]`)

// cardPayee is what a payment's text says about who was paid.
type cardPayee struct {
	name  string // the payee, without its town
	city  string // a known locality, or ""
	whole string // name as the bank wrote it, town included
	card  bool   // the text marks a card purchase
}

// readCardPayee reads a payment's payee and town from counterparty and
// description, whatever the bank. ok only when the payee is named and the
// payment is either a card purchase or names a known town: a transfer to
// a person must never be looked up as a shop.
func readCardPayee(counterparty, description string, localities map[string]bool) (p cardPayee, ok bool) {
	desc := foldUpper(description)
	p.card = hasCardMarker(desc)

	fields := descriptionFields(desc)
	name := cleanWords(strings.Fields(foldUpper(counterparty)))
	if isOnlyMarkers(name) {
		name = ""
	}
	var rest []string
	switch {
	case name != "":
		for _, f := range fields {
			if idx := strings.Index(f, name); idx != -1 {
				rest = append(rest, strings.TrimSpace(f[idx+len(name):]))
			} else {
				rest = append(rest, f)
			}
		}
	case len(fields) > 0:
		name, rest = fields[0], fields[1:]
	}
	if !hasEnoughDistinctiveLetters(name) {
		return cardPayee{}, false
	}
	p.name, p.whole = name, name

	// A town glued to the name only counts on a card purchase: on a
	// transfer, "JUAN PEREZ GARCIA" ends in a surname that is also a town.
	if n, c, ok := splitTrailingTown(name, localities); ok && p.card {
		p.name, p.city = n, c
	} else {
		for _, f := range rest {
			if c, ok := leadingTown(f, localities); ok {
				p.city = c
				break
			}
		}
	}
	return p, p.card || p.city != ""
}

func foldUpper(s string) string {
	return strings.ToUpper(normalizeWhitespace(foldDiacritics(s)))
}

func sortedByLength(phrases []string) []string {
	out := append([]string(nil), phrases...)
	for i := 1; i < len(out); i++ {
		for j := i; j > 0 && len(out[j]) > len(out[j-1]); j-- {
			out[j], out[j-1] = out[j-1], out[j]
		}
	}
	return out
}

var cardMarkerRe = func() *regexp.Regexp {
	quoted := make([]string, len(cardMarkers))
	for i, m := range cardMarkers {
		quoted[i] = regexp.QuoteMeta(m)
	}
	return regexp.MustCompile(`(^|[^\pL\pN])(` + strings.Join(quoted, "|") + `)([^\pL\pN]|$)`)
}()

func hasCardMarker(s string) bool { return cardMarkerRe.MatchString(s) }

// descriptionFields splits a folded description at its separators and at
// every card marker, and cleans each part.
func descriptionFields(desc string) []string {
	// Markers can touch ("BEA, Betaalpas"), so replace until none is left.
	for prev := ""; prev != desc; {
		prev = desc
		desc = cardMarkerRe.ReplaceAllString(desc, "$1|$3")
	}
	var out []string
	for _, part := range fieldSeparators.Split(desc, -1) {
		if f := cleanWords(strings.Fields(part)); f != "" {
			out = append(out, f)
		}
	}
	return out
}

// cleanWords drops dates, amounts, codes and card numbers, filler before
// the payee and country codes after it.
func cleanWords(words []string) string {
	kept := words[:0:0]
	for _, w := range words {
		if !noiseWord.MatchString(strings.Trim(w, ".:")) {
			kept = append(kept, w)
		}
	}
	for len(kept) > 0 && payeeFiller[strings.Trim(kept[0], ".:")] {
		kept = kept[1:]
	}
	for len(kept) > 0 && countryCodes[kept[len(kept)-1]] {
		kept = kept[:len(kept)-1]
	}
	return strings.Join(kept, " ")
}

func isOnlyMarkers(s string) bool {
	return s != "" && strings.TrimSpace(strings.ReplaceAll(cardMarkerRe.ReplaceAllString(s, "$1$3"), "|", "")) == ""
}

const maxTownWords = 3

// splitTrailingTown splits "CARREFOUR ST GIL BE1060 BRUXELLES" into the
// payee and its town, leaving at least one word of payee.
func splitTrailingTown(s string, localities map[string]bool) (name, city string, ok bool) {
	words := strings.Fields(s)
	for n := min(maxTownWords, len(words)-1); n >= 1; n-- {
		if c, ok := exactLocality(strings.Join(words[len(words)-n:], " "), localities); ok {
			name := cleanWords(words[:len(words)-n])
			if hasEnoughDistinctiveLetters(name) {
				return name, c, true
			}
		}
	}
	return "", "", false
}

// leadingTown finds a town at the start of a field ("FR Viry", "Tallinn").
func leadingTown(s string, localities map[string]bool) (string, bool) {
	words := strings.Fields(s)
	for len(words) > 0 && countryCodes[words[0]] {
		words = words[1:]
	}
	for n := min(maxTownWords, len(words)); n >= 1; n-- {
		if c, ok := exactLocality(strings.Join(words[:n], " "), localities); ok {
			return c, true
		}
	}
	return "", false
}

// exactLocality is matchKnownLocality without the edit-distance fallback:
// across a large country's towns, one edit away is too often some word of
// a shop's name.
func exactLocality(candidate string, localities map[string]bool) (string, bool) {
	folded := foldLocalityCandidate(candidate)
	if len([]rune(folded)) < 3 || !localities[folded] {
		return "", false
	}
	return folded, true
}
