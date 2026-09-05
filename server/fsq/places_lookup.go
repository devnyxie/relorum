package fsq

import (
	"database/sql"
	"log"
	"strings"
	"unicode"

	"github.com/devnyxie/jinsei-loop/merchants"
	"github.com/labstack/echo/v5"
)

// fsqAmbiguityMargin: a match is treated as ambiguous - safe to use for
// category, not safe to use for renaming clean_merchant_name - when a
// second, genuinely different place scores within this margin of the
// winner. Confirmed real case: a real "IZAKAYA Wroclaw" transaction
// matches two distinct real restaurants (Izakaya Ramen Bar, Izakaya
// Sushi Rynek) at an identical 1.0 word_similarity - renaming to
// whichever one an arbitrary ORDER BY tie-break happens to pick would
// assert a specific, possibly wrong business name as fact, a materially
// bigger claim than the category (which both share, so is safe either
// way). 0.05 is a starting point, not deeply tuned - same posture as
// fsqWordSimThreshold.
const fsqAmbiguityMargin = 0.05

// fsqWordSimThreshold gates how confident a word_similarity() match must
// be before it's trusted to auto-apply a category with no human
// confirmation (see docs/ideas/foursquare-places-categorization.md's
// trust-model decision). Verified against one real match ("IZAKAYA" vs.
// "Izakaya Ramen Bar"/"Izakaya Sushi Rynek") scoring a clean 1.0 - 0.6
// leaves real headroom below that while still being a meaningfully high
// bar; tune against a broader dry-run sample (see the dry-run endpoint)
// rather than further guessing from just the one confirmed case.
const fsqWordSimThreshold = 0.6

// fsqStrongMajorityFraction: the fraction of near-tied candidates (see
// fsqAmbiguityMargin) a single app category must hold before a local
// majority is trusted outright, without checking the country-wide
// plurality first (see selectBestPlaceMatch/countryWideCategoryPlurality
// below). A bare >50% majority isn't enough on its own - confirmed real
// case: "IKEA" in Janki gives Dining a 60% local "majority" purely
// because that one real-world site happens to have three separately-
// indexed on-site dining sub-venues (café, restaurant, summer grill)
// against one Retail entry, even though the actual transaction is
// almost certainly the furniture store and Shopping is IKEA's larger
// category bucket nationwide. 2/3 is a deliberately round starting
// point, not deeply tuned - same posture as fsqWordSimThreshold.
const fsqStrongMajorityFraction = 2.0 / 3.0

// minDistinctiveNameLetters: a name with fewer real letters than this
// isn't distinctive enough to trust a word_sim match from, full stop -
// not just country-wide as originally thought. Confirmed real
// country-wide case: "P-V" (what stripCorporateSuffixVariant leaves from
// "P-V Sp. z o.o.") is only two real letters, and matches multiple
// entirely unrelated national businesses ("Michał Zarembski PHU V.P.G.",
// "Behavior Tech Computer Europe B V Sp. z o.o.", ...) at word_sim up to
// 1.0, purely from short-fragment trigram coincidence. But confirmed real
// *city-scoped* case too: "JMP" (from "JMP S.A. BIEDRONKA 111",
// progressively dropped down to the bare acronym) matches three entirely
// unrelated "JMP Elektronika Przemysłowa..." businesses at word_sim 1.0
// within Wrocław itself, real local coverage and all - disproving the
// original assumption that a small local candidate pool doesn't carry
// the same short-fragment-coincidence risk as a country-wide one. Every
// real target name that legitimately needs a short candidate is longer
// than this floor: "IKEA" (4), "TIGER" (5), "WITTCHEN" (8), "EMPIK" (5).
const minDistinctiveNameLetters = 4

// hasEnoughDistinctiveLetters counts letters in name's de-boilerplated
// core, not the raw string - "P-V Sp. z o.o." has 7 letters total,
// comfortably over minDistinctiveNameLetters, but almost all of them are
// the generic "Sp. z o.o." corporate suffix (Poland's most common
// company-entity marker, shared by a huge number of unrelated
// businesses), which is exactly what caused the raw string's real
// false-positive match at 0.909 against completely unrelated national
// companies - the actual distinctive content is just "P-V", 2 letters.
// Stripping the same way stripCorporateSuffixVariant (name_variants.go)
// does before counting catches this whether the guard is applied to the
// raw string or an already-corporate-suffix-stripped candidate. Used
// both for the country-wide fallback (lookupPlace) and for
// progressiveTrailingWordDrops (name_variants.go), which is where the
// JMP case above was actually found - it's a general "is this candidate
// too short to trust" check, not a country-wide-specific one.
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
	// Ambiguous is true when a second, differently-named place scored
	// within fsqAmbiguityMargin of this one - safe to use Category from,
	// not safe to use Name from (see fsqAmbiguityMargin doc comment).
	Ambiguous bool
	// CategoryAmbiguous is true when the near-tied candidates (within
	// fsqAmbiguityMargin of the top score) resolve to more than one
	// distinct app category - not safe to categorize from at all, a
	// strictly stronger condition than Ambiguous. Confirmed real case:
	// "IKEA" in Janki ties five ways across Retail, Dining, and Services
	// - Ambiguous alone (name-only, top-2 only) would have let a category
	// through picked by an arbitrary SQL tie-break among genuinely
	// different categories, not just genuinely different business names
	// sharing one category (the Izakaya case Ambiguous was built for).
	CategoryAmbiguous bool
	// CountryWide is true when this match came from the locality-unscoped
	// fallback (queryPlaceCandidates with scopedToCity=false), not the
	// primary city-scoped query - see lookupPlace. A structurally weaker
	// signal than a city-scoped match: searching all of fsq_places instead
	// of one city gives generic name fragments far more chances to
	// spuriously overlap with an unrelated business purely by trigram
	// coincidence. Confirmed real case: the raw counterparty "P-V Sp. z
	// o.o." (Bykow, no local coverage) matches an entirely unrelated
	// "Behavior Tech Computer Europe B V Sp. z o.o." at 0.909 country-wide
	// - well above fsqWordSimThreshold - purely from the generic "Sp. z
	// o.o." corporate-suffix boilerplate both strings share, not any real
	// resemblance. bestPlaceMatch uses this flag to never let a
	// country-wide match's confidence short-circuit trying the cleaned-up
	// nameVariants candidates too (see bestPlaceMatch).
	CountryWide bool
	// QueryName is the exact candidate string this match was found for -
	// set once by selectBestPlaceMatch, regardless of which internal
	// reassignment path (tie-break, majority, plurality) produced the
	// final best row. Used by isSatisfyingMatch's word-coverage check
	// (below) to verify the match actually accounts for the query, not
	// just the original raw counterparty - see allQueryWordsPresent's doc
	// comment.
	QueryName string
}

// lookupPlace queries the locally-imported fsq_places table (see
// server/db/migrations/00007_fsq_places.sql, populated by
// server/db/fsq_import/) for the best word_similarity match of name
// within the given city's locality, and whether a second, meaningfully
// different place came close enough to call it ambiguous.
// word_similarity()/<%, not similarity()/%, is deliberate and verified:
// an extracted merchant fragment is short relative to a place's full
// name, and plain similarity() penalizes it for words the fragment
// never claimed to include, while word_similarity() is built for
// exactly this "does this fragment match well against some word-
// boundary-aligned substring of a longer name" shape.
func (s *Service) lookupPlace(name, city string) (*fsqPlaceMatch, error) {
	matches, err := s.queryPlaceCandidates(name, city, true)
	if err != nil {
		return nil, err
	}
	if len(matches) == 0 {
		// Country-wide fallback: only when the city-scoped query found
		// literally zero rows, not "found but ambiguous" - a distinctive
		// name can still resolve safely searched nationwide (confirmed
		// real case: "WITTCHEN" has no Foursquare coverage at all in
		// Palmiry, but a country-wide search finds real Wittchen stores
		// elsewhere in Poland, at word_sim 1.0). A common name searched
		// this way is far more likely to just hit the ambiguity gate
		// below on the wider candidate set (ties across more, and more
		// different, places) - so this never trades a safe "stays
		// Uncategorized" result for a wrong guess, it only ever adds a
		// chance to recover a genuine locality coverage gap.
		//
		// Guarded by minDistinctiveNameLetters - see its doc comment for
		// the confirmed real false-positive ("P-V") this skips.
		if !hasEnoughDistinctiveLetters(name) {
			return nil, nil
		}
		matches, err = s.queryPlaceCandidates(name, city, false)
		if err != nil {
			return nil, err
		}
		if len(matches) == 0 {
			return nil, nil
		}
	}
	return s.selectBestPlaceMatch(name, matches)
}

// queryPlaceCandidates runs the word_similarity/<% lookup, either scoped
// to city's locality or (scopedToCity=false) across all of fsq_places.
// locality is matched via fsq_immutable_unaccent (see migration
// 00007_fsq_places.sql), not plain lower() equality - confirmed the hard
// way that fsq_places.locality carries real Polish diacritics
// ("Wrocław") while city tokens extracted from bank descriptions are
// plain ASCII ("Wroclaw"); an exact lower(locality) = lower($city) match
// silently returns zero rows for every Polish city with a diacritic
// (Wrocław, Kraków, Łódź, Gdańsk, ...), even though the underlying place
// data and word_similarity() name matching are both otherwise correct.
//
// LIMIT 5, not 1: extra rows are what let selectBestPlaceMatch tell an
// unambiguous match (safe to rename and categorize from) from a
// name-ambiguous one (category only, see Ambiguous), a category-tied one
// with a clear majority (category only, see the majority-category logic
// in selectBestPlaceMatch), or a genuinely category-ambiguous one
// (neither, see CategoryAmbiguous). 5 is a practical cap, not a claim
// that a tie never spans more rows - the confirmed real case (IKEA in
// Janki) ties five ways, so 2 was already known to be too few for the
// category check.
func (s *Service) queryPlaceCandidates(name, city string, scopedToCity bool) ([]fsqPlaceMatch, error) {
	query := `SELECT fsq_place_id, name, category_label,
	                 word_similarity(lower($1), lower(name)) AS word_sim
	          FROM fsq_places
	          WHERE lower($1) <% lower(name)`
	args := []any{name}
	if scopedToCity {
		query += ` AND fsq_immutable_unaccent(lower(locality)) = fsq_immutable_unaccent(lower($2))`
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
// against every candidate within fsqAmbiguityMargin of the top score -
// a tie can span more than two candidates (the IKEA case), so this
// always walks the full near-tied group, not just the runner-up. A
// method on *Service (not a free function) because the no-local-majority
// branch below needs a further DB query (countryWideCategoryPlurality).
func (s *Service) selectBestPlaceMatch(name string, matches []fsqPlaceMatch) (*fsqPlaceMatch, error) {
	best := matches[0]
	topScore := best.WordSim

	// Prefer a tied candidate that actually has a category_label over one
	// that doesn't - Postgres doesn't guarantee a stable tie-break order
	// among equal word_sim scores, so the "first" row can arbitrarily be
	// a same-name/same-category duplicate with category_label unset
	// (confirmed real case: "TK Maxx" in Wrocław has several identical
	// rows, and the one that happened to win the tie-break here had no
	// category_label at all, even though sibling rows do) - only swap
	// within the tied group (within fsqAmbiguityMargin of the top score),
	// so this never trades down to a genuinely worse match.
	for _, m := range matches {
		if topScore-m.WordSim >= fsqAmbiguityMargin {
			break
		}
		if !best.CategoryLabel.Valid && m.CategoryLabel.Valid {
			best = m
		}
	}

	// Count, not just collect, the near-tied candidates' mapped
	// categories - a majority is trusted to categorize from even when
	// names differ, distinct from a genuine even/no-majority split (see
	// CategoryAmbiguous below). Confirmed real cases: "TIGER" in Wrocław
	// ties 5 ways (word_sim 1.0 each) across Shopping (3: two "Flying
	// Tiger Copenhagen" rows plus a generic "flying tiger"), Transport (1:
	// "Tiger Taxi"), and Services (1: an unrelated auto-repair shop also
	// named "Tiger") - Shopping is a clear real majority, and matches the
	// real transaction (a small purchase, not a taxi ride or car repair).
	// "IKEA" in Janki also ties 5 ways at 3 Dining/1 Retail/1 Services - a
	// bare-majority (60%) local Dining win, but the real transaction is
	// almost certainly the furniture store, not a restaurant visit - see
	// fsqStrongMajorityFraction below for why a 60% local majority alone
	// isn't trusted outright.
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

		// A local majority is only trusted outright when it's a strong
		// one (>= fsqStrongMajorityFraction, currently 2/3) - a bare
		// >50% majority is small-sample-sensitive to exactly which
		// sub-venues a single real-world site happens to have separately
		// indexed under (confirmed real case: IKEA's Janki window has
		// three on-site dining sub-venues vs. one Retail entry, giving
		// Dining a 60% "majority" that doesn't reflect the brand's real
		// country-wide category mix - see countryWideCategoryPlurality).
		// A bare majority still falls through to the country-wide check
		// below rather than being used blind; it's only actually applied
		// if the country-wide check comes back empty (no clear country-
		// wide plurality either), as the best available signal.
		strong := majorityCategory != "" && float64(majorityCount) >= float64(validCount)*fsqStrongMajorityFraction

		usedCountryWide := false
		if !strong {
			pluralityCategory, ok, err := s.countryWideCategoryPlurality(name)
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
				// Either a strong local majority, or no usable
				// country-wide plurality was found - fall back to
				// whatever local majority exists (strong or bare) as the
				// best available signal.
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
				// No local majority at all, and no usable country-wide
				// plurality either - genuinely undecidable.
				best.CategoryAmbiguous = true
			}
		}
	}

	// Ambiguous (name-level, gates renaming only) is computed against the
	// final best - including after a majority/plurality-category
	// reassignment above - so it always reflects whether the specific row
	// about to be returned has a differently-named near-tied sibling.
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
// bucket among all confident (word_sim >= fsqWordSimThreshold)
// country-wide matches for name - used only as a tie-breaker when the
// local candidate window (selectBestPlaceMatch) has no clear >50%
// majority. Confirmed real case: "IKEA" nationwide has no majority
// (Shopping 27/61, Dining 23/61 among mapped rows) but Shopping is the
// clear largest single bucket, unlike the local Janki window (see
// selectBestPlaceMatch's doc comment). Returns ok=false if the top two
// buckets are tied (no single clear winner) or nothing confident maps to
// any app category at all - never guesses between two equally-likely
// categories. Guarded by minDistinctiveNameLetters, same as the
// country-wide fallback in lookupPlace - a name too short to search
// country-wide safely is also too short to vote on a category from.
func (s *Service) countryWideCategoryPlurality(name string) (category string, ok bool, err error) {
	if !hasEnoughDistinctiveLetters(name) {
		return "", false, nil
	}
	rows, err := s.DB.Query(
		`SELECT category_label FROM fsq_places
		 WHERE lower($1) <% lower(name) AND word_similarity(lower($1), lower(name)) >= $2`,
		name, fsqWordSimThreshold,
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

// knownLocalities returns the process-lifetime-cached set of real
// fsq_places.locality values - unaccented then upper-cased, to match
// extractCity's own plain-ASCII-uppercase candidates (bank descriptions
// arrive ASCII-only, e.g. "WROCLAW", while fsq_places.locality carries
// real Polish diacritics, e.g. "Wrocław" - same mismatch already fixed
// once for the SQL-side locality comparison in lookupPlace via
// fsq_immutable_unaccent, reused here via the same DB function so both
// sides of every locality comparison in this codebase stay consistent).
// Used by extractCity (extract.go) to validate a candidate city instead
// of trusting an extracted tail on faith. Loaded once ever, not once per
// sync batch - fsq_places only changes via AutoLoadFSQPlacesIfEmpty (see
// Service.knownLocalitiesOnce doc comment, service.go).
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

// bestPlaceMatch tries lookupPlace against the merchant's raw name
// first, and only if that comes back nil, below fsqWordSimThreshold, or
// CountryWide (see fsqPlaceMatch.CountryWide) also tries every strategy
// in nameVariants (name_variants.go) - e.g. converting a leading Arabic
// numeral to Roman ("13 IGIEL" -> "XIII IGIEL"), confirmed against real
// data to turn a 0.33 miss into a 0.64 hit for a real bank/Foursquare
// name mismatch - plus the city-aware cleanup (applyCityAwareVariants,
// same file) for names that have the extracted city or a store/till
// code baked in (confirmed real cases: "DINGTEA WROCLAW", "PEPCO 110652
// WROCLAW 1" - both return zero rows raw, both score 1.0 once cleaned),
// plus progressiveTrailingWordDrops (below) for a trailing token that
// doesn't fit any of those specific patterns (confirmed real cases:
// "EMPIK S.A. SCO" - "SCO", a store-format code, sits after "S.A." so
// the corporate-suffix strip's end-of-string anchor never fires; "ZARA
// HOME MAGNOLIA 124" - "Magnolia" is a real Wrocław mall name baked into
// the POS label, not a suffix/city/digit-code any specific variant
// recognizes). nameVariants is also tried against the cleaned name, not
// just the raw one, so a future case needing both kinds of normalization
// together still works. The CountryWide exception to the early-return is
// deliberate: a raw name's country-wide match is a structurally weaker,
// less-trusted signal (see fsqPlaceMatch.CountryWide's doc comment for
// the confirmed real "P-V Sp. z o.o." false-positive this prevents) -
// always give the cleaned-up candidates a chance to out-score it rather
// than trusting the very first country-wide hit just because it happened
// to clear the threshold. The early-return (and the stopping point for
// progressiveTrailingWordDrops) is gated on isSatisfyingMatch, not just
// WordSim - confirmed real case: raw "EMPIK S.A. SCO" clears
// fsqWordSimThreshold (0.615) matching "Empik School", but that
// category doesn't map to any app category at all, so returning early
// on WordSim alone would silently waste every real fallback opportunity
// below. Keeps whichever single candidate scores highest across every
// attempt, primary included, except progressiveTrailingWordDrops (see
// its own doc comment for why that one stops at the first satisfying
// candidate instead of searching further). Threshold gating stays the
// caller's job too (CategorizeWithFallback and DryRunFSQMatches re-check
// isSatisfyingMatch's same conditions) - this only picks the best
// candidate, it doesn't decide whether that candidate is good enough to
// act on.
//
// isSatisfyingMatch mirrors the acceptance criteria CategorizeWithFallback
// and DryRunFSQMatches apply to a final result - used here only to decide
// when it's safe to stop searching for a better candidate, not to gate
// whether bestPlaceMatch's return value gets acted on (callers still
// re-check it themselves).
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
// non-satisfying one, regardless of score - only among two matches with
// the same satisfying-ness does raw WordSim decide. Confirmed real
// regression this fixes: the raw, untrimmed query "HALF PRICE 01"
// (trailing store code still attached) hits the country-wide fallback
// and scores a deceptively high 0.846 against an unrelated same-brand
// listing in a different city - correctly failing isSatisfyingMatch
// (the "01" has no counterpart in that candidate) - but a plain
// "replace only if strictly higher score" rule let that non-satisfying
// 0.846 permanently block the later, correct, city-scoped "Halfprice"
// match at a mere 0.615, which *does* satisfy once the store code is
// dropped. Once any satisfying match is found, it's never displaced by
// a lower-scoring one (still needs m.WordSim > best.WordSim in that
// branch), preserving the existing "highest-confidence satisfying
// match wins" behavior everywhere else.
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

// polishDiacriticFold strips the Polish diacritics that show up in real
// fsq_places names (e.g. "Igieł", "Wittchen S.A." vs. an ASCII query
// "IGIEL") - the Go-side equivalent of fsq_immutable_unaccent (migration
// 00007_fsq_places.sql), needed here because allQueryWordsPresent does a
// plain Go string comparison, not a SQL one.
var polishDiacriticFold = strings.NewReplacer(
	"ą", "a", "Ą", "A", "ć", "c", "Ć", "C", "ę", "e", "Ę", "E",
	"ł", "l", "Ł", "L", "ń", "n", "Ń", "N", "ó", "o", "Ó", "O",
	"ś", "s", "Ś", "S", "ź", "z", "Ź", "Z", "ż", "z", "Ż", "Z",
)

// normalizeMatchWord folds diacritics, uppercases, and drops everything
// but letters/digits, so "S.A." and "S.A" and "Igieł" and "IGIEL" all
// normalize to a comparable form ("SA", "IGIEL").
func normalizeMatchWord(w string) string {
	w = polishDiacriticFold.Replace(w)
	var b strings.Builder
	for _, r := range w {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(unicode.ToUpper(r))
		}
	}
	return b.String()
}

// allQueryWordsPresent checks that every word in query appears, as a
// whole normalized word, somewhere in candidateName - the real
// distinguishing signal found between a legitimate match and a spurious
// one that only shares a single incidental word. Confirmed real cases:
// query "MEDIA MARKT" against candidate "...n: Media Markt" - both
// "MEDIA" and "MARKT" present, passes, despite a middling 0.688
// word_similarity; query "MENS REPUBLIC" against candidate "Food
// Republic" - "MENS" is nowhere in the candidate (only "Republic" is
// shared), fails, despite a technically-above-threshold 0.643
// word_similarity - "Mens Republic" simply isn't in the imported
// Foursquare data at all, and this stops the coincidental shared-word
// match from being trusted as if it were. Also independently would have
// caught the earlier confirmed "AUTOMATY" vs. "Automatyka" false
// positive (different word entirely, not just a missing one). Every
// already-confirmed-correct match in this feature (IZAKAYA, TK Maxx,
// TIGER, EMPIK, ZARA HOME, DINGTEA, PEPCO, IKEA, WITTCHEN, XIII Igieł)
// has 100% word coverage, so this check costs nothing already working.
// Empty query words (stray punctuation-only tokens) are skipped, never
// counted as missing.
//
// Falls back to a word-boundary-respecting span check when the per-word
// check fails - confirmed real regression this catches: query "HALF
// PRICE" (two words, from the bank descriptor "HALF PRICE 01") against
// the real place "Halfprice" (one word, no space, word_sim 0.615) fails
// the per-word check (neither "HALF" nor "PRICE" equals the single token
// "HALFPRICE"), even though it's plainly the same business - Foursquare
// and the bank just tokenize the name differently. The fallback
// concatenates the query's words into one token ("HALFPRICE") and checks
// it against every contiguous run of the candidate's own words
// concatenated the same way (candidateWordSpans) - "Halfprice" alone
// forms the span "HALFPRICE", an exact match.
//
// Deliberately an exact match against a whole word-run, never a plain
// substring test - confirmed real regression an earlier, looser
// substring-based version of this fallback caused: once "MENS REPUBLIC
// SPOLKA Z" drops all the way to the single word "MENS" (still real
// only because minDistinctiveNameLetters's floor is 4, matching "MENS"
// exactly), a substring check would find "MENS" inside "MENSAHOME"
// (collapsed from the unrelated real place "Mensa Home") purely because
// "Mens" happens to be a prefix of "Mensa" - a coincidence, not a
// shared concept. Requiring an exact match against a full word (or
// word-run) rules that out: "MENS" is never itself a complete word-run
// of "Mensa Home" (its only word-runs are "MENSA", "HOME", and
// "MENSAHOME"), so it's correctly rejected, while "HALFPRICE" still
// exactly equals "Halfprice"'s one-word run.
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
// normalized words, concatenated with no separator - e.g. "Mensa Home"
// yields {"MENSA", "HOME", "MENSAHOME"}. Used by allQueryWordsPresent's
// fallback to bridge a real word-spacing/tokenization difference (see
// its doc comment) without ever matching a partial word.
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

func (s *Service) bestPlaceMatch(name, city string) (*fsqPlaceMatch, error) {
	best, err := s.lookupPlace(name, city)
	if err != nil {
		return nil, err
	}
	if isSatisfyingMatch(best) && !best.CountryWide {
		return best, nil // already confident and useful, and not a country-wide match
	}

	tryCandidate := func(candidate string) {
		m, err := s.lookupPlace(candidate, city)
		if err != nil {
			return // one candidate failing shouldn't sink the whole lookup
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
	for _, base := range bases {
		for _, variant := range nameVariants {
			altName, ok := variant(base)
			if !ok {
				continue
			}
			tryCandidate(altName)
			// Also feed into bases so the progressive-word-drop stage
			// below can refine it further - confirmed real case needing
			// this: "017 SUPER-PHARM POLAND" needs stripLeadingStoreCodeVariant
			// to drop the leading "017" *and then* a trailing word drop
			// to drop "Poland" (which has no counterpart in the real
			// place "Super-Pharm") before it resolves - neither step
			// alone is enough, and previously a nameVariants output was
			// only ever tried once, standalone, never handed on to the
			// word-drop stage.
			bases = append(bases, altName)
		}
	}

	// Last resort: progressively drop trailing words from each base
	// already gathered, stopping at the first satisfying result rather
	// than trying every length - see progressiveTrailingWordDrops' doc
	// comment for why "keep the global max" (this function's usual
	// policy) is unsafe here specifically.
	if !isSatisfyingMatch(best) {
		tryCandidateCityScoped := func(candidate string) {
			matches, err := s.queryPlaceCandidates(candidate, city, true)
			if err != nil || len(matches) == 0 {
				return
			}
			m, err := s.selectBestPlaceMatch(candidate, matches)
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
				// City-scoped only, deliberately never the country-wide
				// fallback lookupPlace/tryCandidate would otherwise reach
				// for a candidate with no local match - confirmed real
				// regression: stacking this already-broad word-dropping
				// search on top of the also-broad country-wide search
				// compounds risk (real false positives found this way:
				// "P-V Sp. z o.o." in Bykow and "AUTOMATY POL VENDING" in
				// Mirkow, both towns with only sparse local coverage,
				// each spuriously matched an unrelated national business
				// once a dropped fragment went country-wide). None of the
				// three confirmed real fixes this strategy targets
				// (EMPIK, ZARA HOME, MEDIA MARKT) needed country-wide -
				// all three had genuine local Wrocław coverage.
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
// patterns leave a transaction Uncategorized does it try the local
// Foursquare Places fallback (extract.go + lookupPlace above +
// mapFSQCategoryToAppCategory, category_map.go) before giving up. Gated
// on Service.FallbackEnabled (env var FSQ_FALLBACK_ENABLED, see
// server/main.go) so the dry-run endpoint can be exercised in production
// while the fallback stays fully inert until match quality is confirmed.
//
// Any failure along the way (fallback disabled, extraction fails, no DB
// match, low confidence, unmapped category) just means the seed's
// Uncategorized result stands - this never blocks or corrupts the base
// merchants.Categorize() result, matching how a DB error is handled
// everywhere else in this design.
//
// Deliberately not folded into merchants.Categorize() itself:
// merchants.Categorize() is pure (no DB, no I/O) and is also called
// directly from server/merchants' GetCorrectionSuggestions, inside a loop
// over query results - giving Categorize() itself a DB dependency would
// turn that into a query fired per loop iteration, for a caller that has
// nothing to do with Places lookups (it only checks whether an existing
// seed pattern already covers a correction).
func (s *Service) CategorizeWithFallback(patterns []merchants.MerchantPattern, counterparty, description, creditDebit string) (category string, cleanName *string, generic bool) {
	category, cleanName, generic = merchants.Categorize(patterns, counterparty, description, creditDebit)
	if category != merchants.Uncategorized || !s.FallbackEnabled {
		return category, cleanName, generic
	}

	name := counterparty
	city, ok := extractCity(counterparty, description, s.knownLocalities())
	if !ok {
		name, city, ok = extractBlikCity(description, s.knownLocalities())
		if !ok {
			return category, cleanName, generic
		}
	}

	match, err := s.bestPlaceMatch(name, city)
	if err != nil || !isSatisfyingMatch(match) {
		return category, cleanName, generic
	}

	appCategory, ok := mapFSQCategoryToAppCategory(match.CategoryLabel.String)
	if !ok {
		return category, cleanName, generic
	}

	// Only rename when the match is unambiguous - the category is safe
	// to use either way (both candidates share it when ambiguous, by
	// construction of the seed/mapping design), but the specific place
	// name is a much more specific claim: confirmed real case, two
	// distinct real restaurants tie for the same "IZAKAYA" transaction,
	// and picking one to assert as the real name would sometimes just be
	// wrong. See fsqAmbiguityMargin.
	if !match.Ambiguous {
		name := match.Name
		cleanName = &name
	}

	// A Foursquare-derived category is a machine guess about a specific
	// merchant, not a known-opaque-rail/aggregator placeholder - generic
	// is always false here, same as any other specific merchant match.
	return appCategory, cleanName, false
}

// dryRunFSQMatchesLimit caps the admin dry-run scan - a review sample,
// not a full backfill (see server/expenses' RecategorizeAll/POST
// /bank/expenses/recategorize for the real backfill path, run only after
// FSQ_FALLBACK_ENABLED is on).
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
// requireAuth+requireAdmin (see main.go). Runs the same extraction +
// lookupPlace + mapFSQCategoryToAppCategory logic CategorizeWithFallback
// uses, over currently-Uncategorized transactions across all users, but
// only reports what *would* happen - never writes anything. Mirrors the
// existing "informational, review-before-acting" posture of
// server/merchants' GetCorrectionSuggestions. Works regardless of
// FallbackEnabled, so match quality can be reviewed before the fallback
// is ever turned on for real.
func (s *Service) DryRunFSQMatches(c *echo.Context) error {
	rows, err := s.DB.Query(
		`SELECT id, COALESCE(counterparty_name, ''), COALESCE(description, '')
		 FROM bank_transactions
		 WHERE category = $1
		 ORDER BY created_at DESC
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
		var id, counterparty, description string
		if err := rows.Scan(&id, &counterparty, &description); err != nil {
			continue
		}

		name := counterparty
		city, ok := extractCity(counterparty, description, s.knownLocalities())
		if !ok {
			name, city, ok = extractBlikCity(description, s.knownLocalities())
			if !ok {
				continue
			}
		}
		match, err := s.bestPlaceMatch(name, city)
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
