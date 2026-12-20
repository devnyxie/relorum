// Package iconkey is the one shared definition of what a valid catalog
// icon key looks like: "namespace:key" (e.g. "brand:netflix",
// "lucide:home", "emoji:1f3af"). Both server/items and server/wishes let a
// user override an auto-derived/default icon with one picked from
// IconPickerModal's catalog tabs, and both persist that choice as a key
// in this exact format - a single validated definition instead of two
// copies of the same regex drifting apart.
package iconkey

import (
	"database/sql"
	"errors"
	"regexp"

	"github.com/google/uuid"
)

var pattern = regexp.MustCompile(`^[a-z]+:[a-z0-9_-]+$`)

// Valid reports whether key matches the catalog key format - mirrors the
// DB-level CHECK on tracked_items.icon_key (00021_item_icons.sql),
// validated here too so a malformed key produces a clean 400 instead of
// a raw constraint-violation 500.
func Valid(key string) bool {
	return pattern.MatchString(key)
}

var (
	ErrConflict       = errors.New("at most one icon override at a time")
	ErrInvalid        = errors.New("invalid icon key")
	ErrCustomNotFound = errors.New("custom icon not found")
)

// Resolve validates a requested icon override for wishes: a
// catalog key, xor one of the user's own uploads, xor neither (the
// default). The values are ready for a nullable column each.
func Resolve(db *sql.DB, userID uuid.UUID, key, customIconID *string) (any, any, error) {
	switch {
	case key != nil && customIconID != nil:
		return nil, nil, ErrConflict
	case key != nil:
		if !Valid(*key) {
			return nil, nil, ErrInvalid
		}
		return *key, nil, nil
	case customIconID != nil:
		id, err := uuid.Parse(*customIconID)
		if err != nil {
			return nil, nil, ErrCustomNotFound
		}
		var owned bool
		if err := db.QueryRow(`SELECT EXISTS(SELECT 1 FROM custom_icons WHERE id=$1 AND user_id=$2)`, id, userID).Scan(&owned); err != nil {
			return nil, nil, err
		}
		if !owned {
			return nil, nil, ErrCustomNotFound
		}
		return nil, id, nil
	}
	return nil, nil, nil
}
