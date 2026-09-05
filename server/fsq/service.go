package fsq

import (
	"database/sql"
	"sync"
)

// Service is the Foursquare Places fallback categorizer. It owns the
// FSQFallbackEnabled gate and the process-lifetime known-localities cache
// itself - both used to live as awkward fields on the old flat App struct
// even though only this package's lookup logic ever touched them.
type Service struct {
	DB *sql.DB
	// FallbackEnabled gates CategorizeWithFallback's Foursquare Places
	// lookup - false leaves the fallback fully inert (the dry-run admin
	// endpoint can still be exercised) so match quality can be reviewed
	// before it's ever allowed to write a real category. See
	// docs/ideas/foursquare-places-categorization.md.
	FallbackEnabled bool

	// knownLocalitiesOnce/knownLocalities: process-lifetime cache of
	// fsq_places.locality values (unaccented, lower-cased), used by
	// extractCity to validate a city candidate instead of trusting an
	// extracted tail on faith - confirmed real case: "TK Maxx Wroclaw
	// Magno" (a truncated mall name trailing the real city) would
	// otherwise be taken whole as the city and never match. Loaded once
	// ever, not once per sync batch - fsq_places only changes via
	// AutoLoadFSQPlacesIfEmpty, which already requires a server restart's
	// worth of staleness tolerance anyway (see
	// docs/ideas/foursquare-places-categorization.md).
	knownLocalitiesOnce sync.Once
	knownLocalitiesMap  map[string]bool
}

func NewService(db *sql.DB, fallbackEnabled bool) *Service {
	return &Service{DB: db, FallbackEnabled: fallbackEnabled}
}
