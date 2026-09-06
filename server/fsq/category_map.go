package fsq

import "strings"

// fsqCategoryTopLevelMap maps the first " > "-separated segment of an
// fsq_places.category_label breadcrumb to this app's category enum.
// Hand-reviewed, PR-gated Go data, same rationale as
// server/merchants/seed.go - a bad mapping silently miscategorizes real
// money, so it stays out of a live-writable table. Income and Transfer
// are never map values - no Foursquare category indicates a salary or a
// bank transfer. Community/Government, Landmarks/Outdoors, and Event are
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

// mapFSQCategoryToAppCategory maps a place's category_label breadcrumb to
// this app's category enum. ok=false means no confident mapping exists -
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
