package main

import "strings"

// fsqCategoryTopLevelMap maps the first " > "-separated segment of an
// fsq_places.category_label breadcrumb to this app's bank-transaction
// category enum (allowedEditCategories, server/expenses.go). Hand-
// reviewed, PR-gated Go data - mirrors merchant_categories_seed.go
// deliberately (see that file's doc comment: this codebase already reverted
// a live-writable categorization table in favor of a hand-reviewed Go
// slice, for the same "a bad mapping silently miscategorizes real money"
// reason).
//
// The real top-level bucket list was pulled from the actual imported
// Poland dataset (server/db/fsq_import/), not guessed: Retail, Business
// and Professional Services, Community and Government, Travel and
// Transportation, Dining and Drinking, Landmarks and Outdoors, Health and
// Medicine, Sports and Recreation, Arts and Entertainment, Event - ten
// buckets, confirmed via
//
//	SELECT split_part(category_label, ' > ', 1), count(*)
//	FROM fsq_places GROUP BY 1 ORDER BY 2 DESC;
//
// Income and Transfer are never map values - no Foursquare POI category
// meaningfully indicates a salary deposit or a bank transfer. Community
// and Government, Landmarks and Outdoors, and Event are deliberately left
// unmapped rather than guessed into a nearest category - none of them
// map confidently onto this app's spend categories, and mapFSQCategoryToAppCategory
// returning ok=false for them correctly falls through to Uncategorized,
// same as an unmapped merchant already does.
var fsqCategoryTopLevelMap = map[string]string{
	"Dining and Drinking":                "Dining",
	"Retail":                             "Shopping",
	"Travel and Transportation":          "Transport",
	"Health and Medicine":                "Health",
	"Arts and Entertainment":             "Entertainment",
	"Business and Professional Services": "Services",
	"Sports and Recreation":              "Entertainment",
}

// fsqCategoryLevel2Overrides refines top-level buckets that are too
// coarse on their own, confirmed against the real level-2 breakdown of
// the imported data:
//   - "Retail > Food and Beverage Retail" (62,369 of 492,679 Retail rows)
//     is where grocery stores/supermarkets actually live - the rest of
//     Retail (fashion, electronics, furniture, ...) is genuinely
//     "Shopping", not "Groceries".
//   - "Sports and Recreation > Gym and Studio" (5,754 of 21,901 rows) is
//     a fitness/health context, not "Entertainment" like the rest of the
//     bucket (paintball, water sports, race tracks, ...).
//   - "Retail > Drugstore" (18,047 rows) and "Retail > Pharmacy" (2,239
//     rows) are the same real-world thing under two different FSQ
//     labels - confirmed real case: real Polish pharmacy chains ("Apteka
//     Białowieska", "DOZ Apteka dbam o zdrowie") fall under "Retail >
//     Drugstore" specifically, and without this override were mapping to
//     generic "Shopping" instead of "Health" - found by comparing FSQ's
//     independent category answer against the already-seeded category
//     for every real synced merchant with a description
//     (merchant_categories_seed.go already gets pharmacies right; this
//     override is what makes an *unseeded* pharmacy resolve correctly
//     too).
//   - "Retail > Convenience Store" (3,684 rows) is where Poland's
//     dominant convenience-store chains (confirmed real case: "Zabka
//     Nano") actually live in FSQ's taxonomy, distinct from "Food and
//     Beverage Retail" above - same "Groceries" spend category as a
//     supermarket, not generic "Shopping".
//
// Keyed by "TopLevel > Level2" for an exact match against the first two
// breadcrumb segments; checked before the top-level-only map.
var fsqCategoryLevel2Overrides = map[string]string{
	"Retail > Food and Beverage Retail":      "Groceries",
	"Sports and Recreation > Gym and Studio": "Health",
	"Retail > Drugstore":                     "Health",
	"Retail > Pharmacy":                      "Health",
	"Retail > Convenience Store":             "Groceries",
}

// mapFSQCategoryToAppCategory maps a place's category_label breadcrumb
// (e.g. "Dining and Drinking > Restaurant > Izakaya Restaurant") to this
// app's category enum. ok=false means no confident mapping exists -
// callers must treat that as "no match", never guess a nearest category.
func mapFSQCategoryToAppCategory(categoryLabel string) (category string, ok bool) {
	if categoryLabel == "" {
		return "", false
	}
	segments := strings.Split(categoryLabel, " > ")
	if len(segments) >= 2 {
		if category, ok := fsqCategoryLevel2Overrides[segments[0]+" > "+segments[1]]; ok {
			return category, true
		}
	}
	category, ok = fsqCategoryTopLevelMap[segments[0]]
	return category, ok
}
