package fsq

import (
	"database/sql"
	"sync"
)

// Service is the Foursquare Places fallback categorizer, owning the
// fallback-enabled gate and the process-lifetime known-localities cache.
type Service struct {
	DB *sql.DB
	// FallbackEnabled gates CategorizeWithFallback's Places lookup - false
	// leaves it fully inert (the dry-run endpoint still works) so match
	// quality can be reviewed before it writes a real category.
	FallbackEnabled bool

	// knownLocalitiesOnce/knownLocalitiesMap: process-lifetime cache of
	// fsq_places.locality values, used by extractCity. Loaded once ever -
	// fsq_places only changes via AutoLoadFSQPlacesIfEmpty, a restart-worthy event.
	knownLocalitiesOnce sync.Once
	knownLocalitiesMap  map[string]bool
}

func NewService(db *sql.DB, fallbackEnabled bool) *Service {
	return &Service{DB: db, FallbackEnabled: fallbackEnabled}
}
