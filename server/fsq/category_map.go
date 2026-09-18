package fsq

import "strings"

// fsqCategoryTopLevelMap maps the first " > "-separated segment of an
// fsq_places.category_label breadcrumb to this app's category enum.
// Hand-reviewed, PR-gated Go data, same rationale as
// server/merchants/seed.go - a bad mapping silently miscategorizes real
// money, so it stays out of a live-writable table. Income, Transfer,
// Other, and Debt & Loans are never map values - no Foursquare category
// indicates a salary, a bank transfer, an unidentified purchase, or a
// loan repayment. Community/Government, Landmarks/Outdoors, and Event are
// deliberately left unmapped rather than guessed onto a nearest category.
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
// coarse alone: groceries/convenience live under "Retail > Food and
// Beverage Retail" and "Retail > Convenience Store", not generic
// Shopping; gyms under "Sports and Recreation > Gym and Studio" are
// Health, not Entertainment; pharmacies show up as both "Retail >
// Drugstore" and "Retail > Pharmacy" and both map to Health. Keyed by
// "TopLevel > Level2", checked before the top-level-only map.
var fsqCategoryLevel2Overrides = map[string]string{
	"Retail > Food and Beverage Retail":      "Groceries",
	"Sports and Recreation > Gym and Studio": "Health",
	"Retail > Drugstore":                     "Health",
	"Retail > Pharmacy":                      "Health",
	"Retail > Convenience Store":             "Groceries",
}

// fsqCategoryUnmapped lists category_label keys (same "TopLevel" /
// "TopLevel > Level2" shape as fsqCategoryLevel2Overrides) that are too
// generic to trust even though their top-level bucket otherwise maps
// confidently - "Business and Professional Services" alone, or its bare
// "Office"/"Business Service"/"Business Center" sub-buckets, cover any
// company's back office (bank, ad agency, utility biller, ...) with no
// signal distinguishing a real service merchant from one that just has an
// office. EXPERIMENTAL: not yet validated against real dry-run data - see
// docs/payment-categorization-limits.md discussion of the Tauron->Services
// false positive this is meant to close.
var fsqCategoryUnmapped = map[string]bool{
	"Business and Professional Services":                    true,
	"Business and Professional Services > Office":           true,
	"Business and Professional Services > Business Service": true,
	"Business and Professional Services > Business Center":  true,
}

// mapFSQCategoryToAppCategory maps a place's category_label breadcrumb to
// this app's category enum. ok=false means no confident mapping exists -
// callers must treat that as "no match", never guess a nearest category.
func mapFSQCategoryToAppCategory(categoryLabel string) (category string, ok bool) {
	if categoryLabel == "" {
		return "", false
	}
	segments := strings.Split(categoryLabel, " > ")
	level2Key := segments[0]
	if len(segments) >= 2 {
		level2Key = segments[0] + " > " + segments[1]
		if fsqCategoryUnmapped[level2Key] {
			return "", false
		}
		if category, ok := fsqCategoryLevel2Overrides[level2Key]; ok {
			return category, true
		}
	} else if fsqCategoryUnmapped[level2Key] {
		return "", false
	}
	category, ok = fsqCategoryTopLevelMap[segments[0]]
	return category, ok
}
