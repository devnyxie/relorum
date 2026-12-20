package fsq

import (
	"database/sql"
	"log"
	"strings"
	"sync"
	"time"
)

// Service categorizes merchants the seed patterns don't know by looking
// them up in the Foursquare place data imported per country (see
// datasets.go).
type Service struct {
	DB *sql.DB

	// Imports run from a separate process, so the cache rechecks
	// place_datasets now and then instead of trusting itself forever.
	mu         sync.Mutex
	checkedAt  time.Time
	stamp      string
	countries  map[string]bool
	localities map[string]map[string]bool // per country, folded and upper-cased
}

func NewService(db *sql.DB) *Service {
	return &Service{DB: db}
}

const datasetsRecheck = time.Minute

// refresh reloads the cached countries and localities when an import or
// removal changed place_datasets since the last check.
func (s *Service) refresh() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.countries != nil && time.Since(s.checkedAt) < datasetsRecheck {
		return
	}
	s.checkedAt = time.Now()

	rows, err := s.DB.Query(`SELECT country, imported_at FROM place_datasets ORDER BY country`)
	if err != nil {
		log.Println("Error loading place datasets:", err)
		if s.countries == nil {
			s.countries, s.localities = map[string]bool{}, map[string]map[string]bool{}
		}
		return
	}
	countries := map[string]bool{}
	var stamp strings.Builder
	for rows.Next() {
		var country string
		var importedAt time.Time
		if err := rows.Scan(&country, &importedAt); err != nil {
			continue
		}
		countries[country] = true
		stamp.WriteString(country + importedAt.String() + ";")
	}
	rows.Close()
	if s.localities != nil && stamp.String() == s.stamp {
		return
	}

	localities := map[string]map[string]bool{}
	if len(countries) > 0 {
		lrows, err := s.DB.Query(`SELECT DISTINCT country, fsq_immutable_unaccent(lower(locality)) FROM fsq_places WHERE locality IS NOT NULL`)
		if err != nil {
			log.Println("Error loading known place localities:", err)
			return
		}
		for lrows.Next() {
			var country, locality string
			if err := lrows.Scan(&country, &locality); err != nil {
				continue
			}
			if localities[country] == nil {
				localities[country] = map[string]bool{}
			}
			localities[country][strings.ToUpper(locality)] = true
		}
		lrows.Close()
	}
	s.stamp, s.countries, s.localities = stamp.String(), countries, localities
}

func (s *Service) hasCountry(country string) bool {
	s.refresh()
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.countries[country]
}

// knownLocalities is country's localities only, so a payment can't
// resolve to a town of the same name elsewhere.
func (s *Service) knownLocalities(country string) map[string]bool {
	s.refresh()
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.localities[country]
}
