// Package iconkey is the one shared definition of what a valid catalog
// icon key looks like: "namespace:key" (e.g. "brand:netflix",
// "lucide:home", "emoji:1f3af"). Both server/items and server/goals let a
// user override an auto-derived/default icon with one picked from
// IconPickerModal's catalog tabs, and both persist that choice as a key
// in this exact format - a single validated definition instead of two
// copies of the same regex drifting apart.
package iconkey

import "regexp"

var pattern = regexp.MustCompile(`^[a-z]+:[a-z0-9_-]+$`)

// Valid reports whether key matches the catalog key format - mirrors the
// DB-level CHECK on tracked_items.icon_key (00021_item_icons.sql),
// validated here too so a malformed key produces a clean 400 instead of
// a raw constraint-violation 500.
func Valid(key string) bool {
	return pattern.MatchString(key)
}
