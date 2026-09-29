package fsq

import (
	"database/sql"
	"log"
	"strings"
	"unicode"

	"github.com/devnyxie/relorum/merchants"
	"github.com/labstack/echo/v5"
	"golang.org/x/text/unicode/norm"
)

// fsqAmbiguityMargin: a second candidate within this margin of the winner
// makes the match ambiguous - safe to use for category (both share it),
// not for renaming clean_merchant_name (could assert the wrong specific
// business). Not deeply tuned - see docs/ideas/foursquare-places-categorization.md.
const fsqAmbiguityMargin = 0.05

// fsqWordSimThreshold gates how confident a word_similarity() match must
// be to auto-apply a category with no human confirmation. Not deeply
// tuned - see the dry-run admin endpoint for reviewing real match quality.
const fsqWordSimThreshold = 0.6

// fsqStrongMajorityFraction: fraction of near-tied candidates (see
// fsqAmbiguityMargin) a single category must hold before a local majority
// is trusted without checking the country-wide plurality first (see
// selectBestPlaceMatch/countryWideCategoryPlurality). A bare >50% majority
// is too sensitive to which sub-venues one real site happens to have
// indexed (e.g. IKEA Janki: 3 dining sub-venues vs 1 retail entry gives
// Dining a spurious 60% "majority").
const fsqStrongMajorityFraction = 2.0 / 3.0

// minDistinctiveNameLetters: below this many letters (after stripping the
// corporate-suffix boilerplate), a name isn't distinctive enough to trust
// a word_sim match from at all, local or country-wide - short fragments
// (e.g. "P-V", "JMP") coincidentally match unrelated businesses at high
// scores purely from shared trigrams. Every real target name needing a
// short candidate clears this floor (IKEA=4, TIGER=5, EMPIK=5).
const minDistinctiveNameLetters = 4

// hasEnoughDistinctiveLetters counts letters in name's de-boilerplated
// core (corporate suffix stripped first) rather than the raw string - see
// minDistinctiveNameLetters.
func hasEnoughDistinctiveLetters(name string) bool {
	core := name
	if stripped, ok := stripCorporateSuffixVariant(core); ok {
		core = stripped
	}
	letters := 0
	for _, r := range core {
		if unicode.IsLetter(r) {
			letters++
		}
	}
	return letters >= minDistinctiveNameLetters
}

type fsqPlaceMatch struct {
	FSQPlaceID    string
	Name          string
	CategoryLabel sql.NullString
	WordSim       float64
	// Ambiguous: a second, differently-named place scored within
	// fsqAmbiguityMargin - safe to use Category, not Name.
	Ambiguous bool
	// CategoryAmbiguous: the near-tied candidates resolve to more than one
	// app category - not safe to categorize from at all (stronger than
	// Ambiguous, which only concerns the name).
	CategoryAmbiguous bool
	// CountryWide: this match came from the locality-unscoped fallback
	// query, a weaker signal than a city-scoped one (a nationwide search
	// gives generic name fragments far more chances to spuriously overlap
	// with an unrelated business). bestPlaceMatch uses this to keep trying
	// cleaned-up name variants rather than trusting the first hit.
	CountryWide bool
	// QueryName is the exact candidate string this match was found for -
	// used by isSatisfyingMatch's word-coverage check.
	QueryName string
}

// lookupPlace finds the best word_similarity match for name within city's
// locality, falling back to a country-wide search only when the
// city-scoped query finds zero rows (never "found but ambiguous" - a
// distinctive name can still resolve safely searched nationwide).
// word_similarity()/<%, not similarity()/%, because an extracted merchant
// fragment is short relative to a place's full name; plain similarity()
// penalizes it for words it never claimed to include.
func (s *Service) lookupPlace(name, city, country string) (*fsqPlaceMatch, error) {
	matches, err := s.queryPlaceCandidates(name, city, country, true)
	if err != nil {
		return nil, err
	}
	if len(matches) == 0 {
		if !hasEnoughDistinctiveLetters(name) {
			return nil, nil
		}
		matches, err = s.queryPlaceCandidates(name, city, country, false)
		if err != nil {
			return nil, err
		}
		if len(matches) == 0 {
			return nil, nil
		}
	}
	return s.selectBestPlaceMatch(name, country, matches)
}

// queryPlaceCandidates runs the word_similarity/<% lookup, scoped to
// city's locality or (scopedToCity=false) to every fsq_places row for
// country - always country-bounded, never truly global, since
// fsq_places holds more than one country's rows (see
// 00027_fsq_places_country.sql) and an unrelated country's data would
// otherwise be free to win a nationwide word_sim tie. locality is matched
// via fsq_immutable_unaccent, not plain lower() equality -
// fsq_places.locality carries real diacritics ("Wrocław", "Č") while
// extracted city tokens are plain ASCII ("Wroclaw").
//
// LIMIT 5, not 1: extra rows are what let selectBestPlaceMatch tell an
// unambiguous match from a name-ambiguous one, a category-tied one with a
// clear majority, or a genuinely category-ambiguous one. 5 is a practical
// cap - the IKEA-in-Janki case ties five ways, so 2 was already too few.
func (s *Service) queryPlaceCandidates(name, city, country string, scopedToCity bool) ([]fsqPlaceMatch, error) {
	query := `SELECT fsq_place_id, name, category_label,
	                 word_similarity(lower($1), lower(name)) AS word_sim
	          FROM fsq_places
	          WHERE country = $2 AND lower($1) <% lower(name)`
	args := []any{name, country}
	if scopedToCity {
		query += ` AND fsq_immutable_unaccent(lower(locality)) = fsq_immutable_unaccent(lower($3))`
		args = append(args, city)
	}
	query += ` ORDER BY word_sim DESC LIMIT 5`

	rows, err := s.DB.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var matches []fsqPlaceMatch
	for rows.Next() {
		var m fsqPlaceMatch
		if err := rows.Scan(&m.FSQPlaceID, &m.Name, &m.CategoryLabel, &m.WordSim); err != nil {
			return nil, err
		}
		m.CountryWide = !scopedToCity
		matches = append(matches, m)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return matches, nil
}

// selectBestPlaceMatch picks the representative match from a
// word_sim-ordered candidate list and computes Ambiguous/CategoryAmbiguous
// against every candidate within fsqAmbiguityMargin of the top score - a
// tie can span more than two candidates, so this always walks the full
// near-tied group. A method on *Service (not a free function) because the
// no-local-majority branch needs a further DB query.
func (s *Service) selectBestPlaceMatch(name, country string, matches []fsqPlaceMatch) (*fsqPlaceMatch, error) {
	best := matches[0]
	topScore := best.WordSim

	// Prefer a tied candidate with a category_label over one without -
	// Postgres doesn't guarantee a stable tie-break order among equal
	// word_sim scores, so the "first" row can arbitrarily be a duplicate
	// with category_label unset even though a sibling row has one.
	for _, m := range matches {
		if topScore-m.WordSim >= fsqAmbiguityMargin {
			break
		}
		if !best.CategoryLabel.Valid && m.CategoryLabel.Valid {
			best = m
		}
	}

	// Count (not just collect) the near-tied candidates' mapped
	// categories - a majority is trusted to categorize from even when
	// names differ (e.g. "TIGER" ties 5 ways across Shopping/Transport/
	// Services, with Shopping a clear real majority).
	categoryCounts := map[string]int{}
	validCount := 0
	for _, m := range matches {
		if topScore-m.WordSim >= fsqAmbiguityMargin {
			break
		}
		if m.CategoryLabel.Valid {
			if cat, ok := mapFSQCategoryToAppCategory(m.CategoryLabel.String); ok {
				categoryCounts[cat]++
				validCount++
			}
		}
	}

	if len(categoryCounts) > 1 {
		majorityCategory, majorityCount := "", 0
		for cat, count := range categoryCounts {
			if count*2 > validCount {
				majorityCategory, majorityCount = cat, count
				break
			}
		}

		// A local majority is only trusted outright when strong (>=
		// fsqStrongMajorityFraction) - see that const's doc comment. A
		// bare majority falls through to the country-wide check below,
		// used only if that also comes back empty.
		strong := majorityCategory != "" && float64(majorityCount) >= float64(validCount)*fsqStrongMajorityFraction

		usedCountryWide := false
		if !strong {
			pluralityCategory, ok, err := s.countryWideCategoryPlurality(name, country)
			if err != nil {
				return nil, err
			}
			if ok {
				for _, m := range matches {
					if topScore-m.WordSim >= fsqAmbiguityMargin {
						break
					}
					if m.CategoryLabel.Valid {
						if cat, ok2 := mapFSQCategoryToAppCategory(m.CategoryLabel.String); ok2 && cat == pluralityCategory {
							best = m
							usedCountryWide = true
							break
						}
					}
				}
			}
		}

		if !usedCountryWide {
			if majorityCategory != "" {
				for _, m := range matches {
					if topScore-m.WordSim >= fsqAmbiguityMargin {
						break
					}
					if m.CategoryLabel.Valid {
						if cat, ok := mapFSQCategoryToAppCategory(m.CategoryLabel.String); ok && cat == majorityCategory {
							best = m
							break
						}
					}
				}
			} else {
				// No local majority and no usable country-wide plurality -
				// genuinely undecidable.
				best.CategoryAmbiguous = true
			}
		}
	}

	// Ambiguous is computed against the final best (post-reassignment
	// above), so it always reflects whether the row about to be returned
	// has a differently-named near-tied sibling.
	for _, m := range matches {
		if topScore-m.WordSim >= fsqAmbiguityMargin {
			break
		}
		if !strings.EqualFold(best.Name, m.Name) {
			best.Ambiguous = true
			break
		}
	}

	best.QueryName = name
	return &best, nil
}

// countryWideCategoryPlurality returns the largest single app-category
// bucket among all confident (word_sim >= fsqWordSimThreshold) matches
// for name within country - a tie-breaker used only when the local
// candidate window has no clear >50% majority. ok=false if the top two
// buckets tie or nothing confident maps to any app category - never
// guesses between two equally-likely categories.
func (s *Service) countryWideCategoryPlurality(name, country string) (category string, ok bool, err error) {
	if !hasEnoughDistinctiveLetters(name) {
		return "", false, nil
	}
	rows, err := s.DB.Query(
		`SELECT category_label FROM fsq_places
		 WHERE country = $1 AND lower($2) <% lower(name) AND word_similarity(lower($2), lower(name)) >= $3`,
		country, name, fsqWordSimThreshold,
	)
	if err != nil {
		return "", false, err
	}
	defer rows.Close()

	counts := map[string]int{}
	for rows.Next() {
		var cat sql.NullString
		if err := rows.Scan(&cat); err != nil {
			return "", false, err
		}
		if !cat.Valid {
			continue
		}
		if appCat, ok := mapFSQCategoryToAppCategory(cat.String); ok {
			counts[appCat]++
		}
	}
	if err := rows.Err(); err != nil {
		return "", false, err
	}

	bestCat, bestCount, runnerUpCount := "", 0, 0
	for cat, n := range counts {
		if n > bestCount {
			bestCat, runnerUpCount, bestCount = cat, bestCount, n
		} else if n > runnerUpCount {
			runnerUpCount = n
		}
	}
	if bestCount == 0 || bestCount == runnerUpCount {
		return "", false, nil
	}
	return bestCat, true, nil
}

// knownLocalities returns the process-lifetime-cached, unaccented+upper-
// cased set of real fsq_places.locality values, matching extractCity's
// plain-ASCII-uppercase candidates. Loaded once ever - fsq_places only
// changes via AutoLoadFSQPlacesIfEmpty (a server-restart-worthy event).
func (s *Service) knownLocalities() map[string]bool {
	s.knownLocalitiesOnce.Do(func() {
		localities := map[string]bool{}
		rows, err := s.DB.Query(`SELECT DISTINCT fsq_immutable_unaccent(lower(locality)) FROM fsq_places WHERE locality IS NOT NULL`)
		if err != nil {
			log.Println("Error loading known fsq_places localities:", err)
			s.knownLocalitiesMap = localities
			return
		}
		defer rows.Close()
		for rows.Next() {
			var locality string
			if err := rows.Scan(&locality); err != nil {
				continue
			}
			localities[strings.ToUpper(locality)] = true
		}
		s.knownLocalitiesMap = localities
	})
	return s.knownLocalitiesMap
}

// bestPlaceMatch tries lookupPlace against the raw name first, and only if
// that comes back nil, below fsqWordSimThreshold, or CountryWide (a
// weaker, less-trusted signal - see fsqPlaceMatch.CountryWide) also tries
// every strategy in nameVariants plus the city-aware cleanup
// (applyCityAwareVariants) and finally progressiveTrailingWordDrops for a
// trailing token none of the specific variants catch. nameVariants is
// also tried against the cleaned name, not just the raw one, and each
// variant output feeds back into bases so later strategies can refine it
// further (e.g. "017 SUPER-PHARM POLAND" needs a leading-code strip *and*
// a trailing-word drop, neither alone is enough).
//
// The early-return and drop-loop's stopping point are both gated on
// isSatisfyingMatch, not just WordSim - a match can clear the threshold
// against a category that doesn't map to anything in this app, which
// WordSim alone can't see. Keeps whichever single candidate scores
// highest across every attempt, except progressiveTrailingWordDrops
// (which stops at the first satisfying candidate - see its own doc
// comment for why "keep the global max" is unsafe there specifically).
func isSatisfyingMatch(m *fsqPlaceMatch) bool {
	if m == nil || m.WordSim < fsqWordSimThreshold || m.CategoryAmbiguous || !m.CategoryLabel.Valid {
		return false
	}
	if !allQueryWordsPresent(m.QueryName, m.Name) {
		return false
	}
	_, ok := mapFSQCategoryToAppCategory(m.CategoryLabel.String)
	return ok
}

// isBetterCandidate decides whether m should replace best in
// bestPlaceMatch's search. A satisfying match always beats a
// non-satisfying one regardless of score - a non-satisfying but
// high-scoring country-wide match (e.g. a trailing store code still
// attached) would otherwise permanently block a later, correct,
// lower-scoring city-scoped match. Once satisfying, only a higher score
// displaces it.
func isBetterCandidate(m, best *fsqPlaceMatch) bool {
	if best == nil {
		return true
	}
	mSatisfying, bestSatisfying := isSatisfyingMatch(m), isSatisfyingMatch(best)
	if mSatisfying != bestSatisfying {
		return mSatisfying
	}
	return m.WordSim > best.WordSim
}

// nonDecomposingLetterFold handles Latin-script letters that carry no
// Unicode canonical decomposition, so foldDiacritics' NFD-based strip
// below can't reach them the normal way - just the ones that actually
// show up in supported countries' names (currently Polish Ł/ł), not a
// blanket transliteration table for every language.
var nonDecomposingLetterFold = strings.NewReplacer("ł", "l", "Ł", "L")

// foldDiacritics strips diacritics for a plain Go string comparison
// (allQueryWordsPresent) - the Go-side equivalent of
// fsq_immutable_unaccent used SQL-side (Postgres' generic unaccent
// dictionary). General Unicode NFD decomposition, not a hand-rolled
// per-language rune map, so it works for every supported country's
// diacritics (Polish "ą"->"a", Czech "č"->"c", etc.) without needing an
// entry added per new country - only nonDecomposingLetterFold's letters
// need one, since NFD has no decomposition for those at all.
func foldDiacritics(s string) string {
	s = nonDecomposingLetterFold.Replace(s)
	var b strings.Builder
	for _, r := range norm.NFD.String(s) {
		if unicode.Is(unicode.Mn, r) {
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}

// normalizeMatchWord folds diacritics, uppercases, and drops everything
// but letters/digits, so "S.A." and "Igieł" and "IGIEL" all normalize to
// a comparable form.
func normalizeMatchWord(w string) string {
	w = foldDiacritics(w)
	var b strings.Builder
	for _, r := range w {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(unicode.ToUpper(r))
		}
	}
	return b.String()
}

// allQueryWordsPresent checks every word in query appears, as a whole
// normalized word, somewhere in candidateName - distinguishes a
// legitimate match from one sharing only a single incidental word (e.g.
// "MENS REPUBLIC" vs "Food Republic" share only "Republic").
//
// Falls back to a word-boundary-respecting span check when the per-word
// check fails, to bridge a tokenization mismatch: "HALF PRICE" (two
// words) vs "Halfprice" (one word, no space) - concatenates the query's
// words into one token and checks it against every contiguous run of the
// candidate's own words concatenated the same way. Deliberately an exact
// match against a whole word-run, never a substring, so "MENS" doesn't
// spuriously match inside "MENSAHOME" just because it's a prefix.
func allQueryWordsPresent(query, candidateName string) bool {
	candidateWords := map[string]bool{}
	for _, w := range strings.Fields(candidateName) {
		if nw := normalizeMatchWord(w); nw != "" {
			candidateWords[nw] = true
		}
	}
	allPresent := true
	for _, w := range strings.Fields(query) {
		nw := normalizeMatchWord(w)
		if nw == "" {
			continue
		}
		if !candidateWords[nw] {
			allPresent = false
			break
		}
	}
	if allPresent {
		return true
	}

	collapsedQuery := normalizeMatchWord(query)
	if collapsedQuery == "" {
		return false
	}
	return candidateWordSpans(candidateName)[collapsedQuery]
}

// candidateWordSpans returns every contiguous run of candidateName's
// normalized words concatenated with no separator - e.g. "Mensa Home"
// yields {"MENSA", "HOME", "MENSAHOME"}.
func candidateWordSpans(candidateName string) map[string]bool {
	var words []string
	for _, w := range strings.Fields(candidateName) {
		if nw := normalizeMatchWord(w); nw != "" {
			words = append(words, nw)
		}
	}
	spans := map[string]bool{}
	for start := 0; start < len(words); start++ {
		var b strings.Builder
		for end := start; end < len(words); end++ {
			b.WriteString(words[end])
			spans[b.String()] = true
		}
	}
	return spans
}

func (s *Service) bestPlaceMatch(name, city, country string) (*fsqPlaceMatch, error) {
	best, err := s.lookupPlace(name, city, country)
	if err != nil {
		return nil, err
	}
	if isSatisfyingMatch(best) && !best.CountryWide {
		return best, nil
	}

	tryCandidate := func(candidate string) {
		m, err := s.lookupPlace(candidate, city, country)
		if err != nil {
			return
		}
		if m != nil && isBetterCandidate(m, best) {
			best = m
		}
	}

	bases := []string{name}
	if cleaned := applyCityAwareVariants(name, city); cleaned != name {
		bases = append(bases, cleaned)
		tryCandidate(cleaned)
	}
	// Index-based, not "for _, base := range bases": bases grows inside this
	// loop, and a plain range snapshots its length up front, so a variant's
	// output would never get its own turn through nameVariants. Indexing
	// live off len(bases) lets independent strips compose within one pass
	// (e.g. stripGatewayPrefixVariant's "PayU*rossmann.pl" -> "rossmann.pl"
	// then getting picked up by stripDomainSuffixVariant -> "rossmann"),
	// instead of needing one combined regex per combination.
	for i := 0; i < len(bases); i++ {
		base := bases[i]
		for _, variant := range nameVariants {
			altName, ok := variant(base)
			if !ok {
				continue
			}
			tryCandidate(altName)
			bases = append(bases, altName)
		}
	}

	// Last resort: progressively drop trailing words from each base
	// gathered so far, stopping at the first satisfying result (see
	// progressiveTrailingWordDrops for why trying every length is unsafe
	// here). City-scoped only, deliberately never country-wide - stacking
	// both broad searches compounds false-positive risk.
	if !isSatisfyingMatch(best) {
		tryCandidateCityScoped := func(candidate string) {
			matches, err := s.queryPlaceCandidates(candidate, city, country, true)
			if err != nil || len(matches) == 0 {
				return
			}
			m, err := s.selectBestPlaceMatch(candidate, country, matches)
			if err != nil {
				return
			}
			if isBetterCandidate(m, best) {
				best = m
			}
		}
		for _, base := range bases {
			if isSatisfyingMatch(best) {
				break
			}
			for _, dropped := range progressiveTrailingWordDrops(base) {
				tryCandidateCityScoped(dropped)
				if isSatisfyingMatch(best) {
					break
				}
			}
		}
	}

	return best, nil
}

// CategorizeWithFallback wraps merchants.Categorize(): only when the seed
// patterns leave a transaction Uncategorized does it try the Foursquare
// Places fallback. Gated on Service.FallbackEnabled so the dry-run
// endpoint can be exercised in production while the fallback stays inert
// until match quality is confirmed. Any failure along the way just means
// the seed's Uncategorized result stands.
//
// fsqPlaceID is non-nil only when the match is both satisfying AND
// unambiguous - the same bar cleanName's rename already requires (see
// below). Callers use it to get-or-create a merchants row
// (GetOrCreateMerchantByFSQPlace) and group same-merchant transactions
// under one merchant_id, same mechanism as a seed-pattern merchant - but
// asserting a specific place identity is a stronger claim than the
// category alone, so an ambiguous match (e.g. one of several tied
// Biedronka branches) never gets one: merging distinct physical branches
// under a single merchant_id would be wrong, not just imprecise.
//
// Deliberately not folded into merchants.Categorize() itself: that stays
// pure (no DB/IO) since it's also called per-loop-iteration from
// server/merchants' GetCorrectionSuggestions, which has nothing to do
// with Places lookups.
//
// country (the transaction's own user's stored country, e.g. "PL", "CZ")
// scopes every fsq_places query this makes, including the nationwide
// fallback - fsq_places holds more than one country's rows (see
// 00027_fsq_places_country.sql), so an unscoped query would let an
// unrelated country's place data win a match.
func (s *Service) CategorizeWithFallback(patterns []merchants.MerchantPattern, counterparty, description, creditDebit, country string) (category string, cleanName *string, generic bool, fsqPlaceID *string) {
	category, cleanName, generic = merchants.Categorize(patterns, counterparty, description, creditDebit)
	if !s.FallbackEnabled {
		return category, cleanName, generic, nil
	}
	// Only a *specific* merchant pattern (see HasSpecificMerchantPattern)
	// stands as final - Categorize() already assigning a category from a
	// bare category-word/generic-keyword pattern (e.g. "FOOD" matching
	// "Hindus Food 91030") is exactly the same "no real identity resolved"
	// situation as Uncategorized, just with a category guess already
	// attached. Skipping the fallback whenever category merely wasn't
	// Uncategorized used to block it from ever running for these - a real
	// merchant, physically real, just never given a chance.
	if category != merchants.Uncategorized && merchants.HasSpecificMerchantPattern(patterns, counterparty, description, creditDebit) {
		return category, cleanName, generic, nil
	}

	name := counterparty
	city, ok := extractCity(counterparty, description, s.knownLocalities())
	if !ok {
		name, city, ok = extractRefundCity(description, s.knownLocalities())
		if !ok {
			name, city, ok = extractBlikCity(description, s.knownLocalities())
			if !ok {
				return category, cleanName, generic, nil
			}
		}
	}

	match, err := s.bestPlaceMatch(name, city, country)
	if err != nil || !isSatisfyingMatch(match) {
		return category, cleanName, generic, nil
	}

	appCategory, ok := mapFSQCategoryToAppCategory(match.CategoryLabel.String)
	if !ok {
		return category, cleanName, generic, nil
	}

	// Only rename/identify when unambiguous - the category is safe either
	// way (both candidates share it by construction), but asserting a
	// specific place name or identity is a stronger claim that can be wrong
	// (e.g. two distinct restaurants tying for the same "IZAKAYA"
	// transaction).
	if !match.Ambiguous {
		name := match.Name
		cleanName = &name
		placeID := match.FSQPlaceID
		fsqPlaceID = &placeID
	}

	return appCategory, cleanName, false, fsqPlaceID
}

// dryRunFSQMatchesLimit caps the admin dry-run scan - a review sample, not
// a full backfill (see server/expenses' RecategorizeAll for that).
const dryRunFSQMatchesLimit = 200

type fsqDryRunResult struct {
	TransactionID     string  `json:"transaction_id"`
	Counterparty      string  `json:"counterparty"`
	Description       string  `json:"description"`
	ExtractedCity     string  `json:"extracted_city"`
	FSQPlaceID        string  `json:"fsq_place_id"`
	FSQPlaceName      string  `json:"fsq_place_name"`
	CategoryLabel     string  `json:"category_label"`
	WordSim           float64 `json:"word_similarity"`
	Ambiguous         bool    `json:"ambiguous"`
	CategoryAmbiguous bool    `json:"category_ambiguous"`
	AppCategory       string  `json:"app_category"`
	WouldApply        bool    `json:"would_apply"`
	WouldRename       bool    `json:"would_rename"`
}

// DryRunFSQMatches - GET /admin/fsq-places/dry-run, wrapped in
// requireAuth+requireAdmin. Runs the same lookup CategorizeWithFallback
// uses over currently-Uncategorized transactions across all users, but
// only reports what *would* happen - never writes anything. Works
// regardless of FallbackEnabled, so match quality can be reviewed before
// the fallback is turned on for real.
func (s *Service) DryRunFSQMatches(c *echo.Context) error {
	// Joined through to bank_accounts/bank_connections/users (same path
	// as expenses.RecategorizeAll) rather than just bank_transactions -
	// bestPlaceMatch needs each transaction's own user's country to scope
	// its fsq_places queries correctly (see CategorizeWithFallback's doc
	// comment).
	rows, err := s.DB.Query(
		`SELECT t.id, COALESCE(t.counterparty_name, ''), COALESCE(t.description, ''), u.country
		 FROM bank_transactions t
		 JOIN bank_accounts ba ON ba.id = t.account_id
		 JOIN bank_connections bc ON bc.id = ba.connection_id
		 JOIN users u ON u.id = bc.user_id
		 WHERE t.category = $1
		 ORDER BY t.created_at DESC
		 LIMIT $2`,
		merchants.Uncategorized, dryRunFSQMatchesLimit,
	)
	if err != nil {
		log.Println("Error querying uncategorized transactions for FSQ dry-run:", err)
		return c.JSON(500, "internal server error")
	}
	defer rows.Close()

	results := []fsqDryRunResult{}
	for rows.Next() {
		var id, counterparty, description, country string
		if err := rows.Scan(&id, &counterparty, &description, &country); err != nil {
			continue
		}

		name := counterparty
		city, ok := extractCity(counterparty, description, s.knownLocalities())
		if !ok {
			name, city, ok = extractRefundCity(description, s.knownLocalities())
			if !ok {
				name, city, ok = extractBlikCity(description, s.knownLocalities())
				if !ok {
					continue
				}
			}
		}
		match, err := s.bestPlaceMatch(name, city, country)
		if err != nil || match == nil {
			continue
		}

		result := fsqDryRunResult{
			TransactionID:     id,
			Counterparty:      counterparty,
			Description:       description,
			ExtractedCity:     city,
			FSQPlaceID:        match.FSQPlaceID,
			FSQPlaceName:      match.Name,
			WordSim:           match.WordSim,
			Ambiguous:         match.Ambiguous,
			CategoryAmbiguous: match.CategoryAmbiguous,
		}
		if match.CategoryLabel.Valid {
			result.CategoryLabel = match.CategoryLabel.String
			if appCategory, ok := mapFSQCategoryToAppCategory(match.CategoryLabel.String); ok {
				result.AppCategory = appCategory
				result.WouldApply = isSatisfyingMatch(match)
				result.WouldRename = result.WouldApply && !match.Ambiguous
			}
		}
		results = append(results, result)
	}

	return c.JSON(200, results)
}
