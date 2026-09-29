package fsq

import (
	"context"
	"database/sql"
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/parquet-go/parquet-go"
)

// fsqPlacesParquetGlob matches every per-country extract
// server/db/fsq_import/extract.sql produces (see that directory's
// README.md), relative to the server binary's working directory (same
// CWD-relative convention as goose.Up(db, "db/migrations") in main.go).
// One file per country, loaded together - adding a country is dropping a
// new file next to the existing ones, nothing here needs to change.
const fsqPlacesParquetGlob = "db/fsq_import/fsq_places_*.parquet"

// fsqPlacesBatchSize bounds how many rows are held in memory at once
// while streaming a Parquet file into Postgres.
const fsqPlacesBatchSize = 2000

// fsqPlaceParquetRow mirrors the five columns server/db/fsq_import/extract.sql
// writes - a real Parquet NULL becomes a nil pointer here, mapping to SQL
// NULL for the nullable columns in 00007_fsq_places.sql.
type fsqPlaceParquetRow struct {
	FsqPlaceID    string  `parquet:"fsq_place_id"`
	Name          string  `parquet:"name"`
	Country       string  `parquet:"country"`
	Locality      *string `parquet:"locality,optional"`
	CategoryLabel *string `parquet:"category_label,optional"`
}

// AutoLoadFSQPlacesIfEmpty populates fsq_places from the local Parquet
// extract the first time the server boots against an empty table (usually
// right after a migration reset - fsq_places is bulk reference data no
// migration seeds). Every later restart is a single COUNT(*) no-op.
// Entirely best-effort: any failure just logs and leaves the Foursquare
// fallback returning no matches until a maintainer re-runs extract.sql.
func (s *Service) AutoLoadFSQPlacesIfEmpty() {
	if !s.FallbackEnabled {
		return
	}

	var count int
	if err := s.DB.QueryRow(`SELECT count(*) FROM fsq_places`).Scan(&count); err != nil {
		log.Printf("fsq_places auto-load: could not check row count: %v", err)
		return
	}
	if count > 0 {
		return
	}

	paths, err := filepath.Glob(fsqPlacesParquetGlob)
	if err != nil {
		log.Printf("fsq_places auto-load: invalid glob %s: %v", fsqPlacesParquetGlob, err)
		return
	}
	if len(paths) == 0 {
		log.Printf(
			"fsq_places is empty and no local dataset found matching %s - the Foursquare fallback will return no matches until a maintainer re-runs server/db/fsq_import/extract.sql and restarts the server",
			fsqPlacesParquetGlob,
		)
		return
	}

	rowCount, err := loadFSQPlacesFromParquetFiles(s.DB, paths)
	if err != nil {
		log.Printf("fsq_places auto-load: %v", err)
		return
	}
	log.Printf("fsq_places auto-load: loaded %d rows from %d file(s) matching %s", rowCount, len(paths), fsqPlacesParquetGlob)
}

// loadFSQPlacesFromParquetFiles drops fsq_places' two indexes, truncates
// it, bulk-copies every row from every path (one per country - see
// fsqPlacesParquetGlob) via Postgres' binary copy protocol (far faster
// than row-by-row INSERT at this size), then rebuilds the indexes in a
// deferred step regardless of whether the copies succeeded.
func loadFSQPlacesFromParquetFiles(db *sql.DB, paths []string) (rowCount int64, err error) {
	if _, err := db.Exec(`DROP INDEX IF EXISTS fsq_places_name_trgm_idx`); err != nil {
		return 0, fmt.Errorf("dropping fsq_places_name_trgm_idx: %w", err)
	}
	if _, err := db.Exec(`DROP INDEX IF EXISTS fsq_places_locality_lower_idx`); err != nil {
		return 0, fmt.Errorf("dropping fsq_places_locality_lower_idx: %w", err)
	}
	defer func() {
		if _, idxErr := db.Exec(`CREATE INDEX IF NOT EXISTS fsq_places_name_trgm_idx ON fsq_places USING gin (lower(name) gin_trgm_ops)`); idxErr != nil {
			log.Printf("fsq_places auto-load: error rebuilding fsq_places_name_trgm_idx: %v", idxErr)
		}
		if _, idxErr := db.Exec(`CREATE INDEX IF NOT EXISTS fsq_places_locality_lower_idx ON fsq_places (fsq_immutable_unaccent(lower(locality)))`); idxErr != nil {
			log.Printf("fsq_places auto-load: error rebuilding fsq_places_locality_lower_idx: %v", idxErr)
		}
	}()

	if _, err := db.Exec(`TRUNCATE fsq_places`); err != nil {
		return 0, fmt.Errorf("truncating fsq_places: %w", err)
	}

	for _, path := range paths {
		n, err := loadFSQPlacesFromParquetFile(db, path)
		rowCount += n
		if err != nil {
			return rowCount, err
		}
	}
	return rowCount, nil
}

// loadFSQPlacesFromParquetFile copies every row of one country's extract
// into fsq_places. Recovers from a panic (parquet.NewGenericReader panics
// rather than erroring on a malformed file) and reports it as a normal
// error instead.
func loadFSQPlacesFromParquetFile(db *sql.DB, path string) (rowCount int64, err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("panic reading %s: %v", path, r)
		}
	}()

	f, err := os.Open(path)
	if err != nil {
		return 0, fmt.Errorf("opening %s: %w", path, err)
	}
	defer f.Close()

	pr := parquet.NewGenericReader[fsqPlaceParquetRow](f)
	defer pr.Close()

	ctx := context.Background()
	sqlConn, err := db.Conn(ctx)
	if err != nil {
		return 0, fmt.Errorf("acquiring connection: %w", err)
	}
	defer sqlConn.Close()

	batch := make([]fsqPlaceParquetRow, fsqPlacesBatchSize)
	batchIdx, batchLen := 0, 0
	eof := false
	var readErr error

	copySrc := pgx.CopyFromFunc(func() ([]any, error) {
		for batchIdx >= batchLen {
			if eof {
				return nil, nil
			}
			n, rerr := pr.Read(batch)
			batchLen, batchIdx = n, 0
			if rerr != nil {
				if rerr == io.EOF {
					eof = true
				} else {
					readErr = rerr
					return nil, rerr
				}
			}
			if n == 0 {
				return nil, nil
			}
		}
		row := batch[batchIdx]
		batchIdx++
		var locality, category any
		if row.Locality != nil {
			locality = *row.Locality
		}
		if row.CategoryLabel != nil {
			category = *row.CategoryLabel
		}
		return []any{row.FsqPlaceID, row.Name, row.Country, locality, category}, nil
	})

	err = sqlConn.Raw(func(driverConn any) error {
		conn, ok := driverConn.(*stdlib.Conn)
		if !ok {
			return fmt.Errorf("unexpected driver connection type %T", driverConn)
		}
		n, copyErr := conn.Conn().CopyFrom(
			ctx,
			pgx.Identifier{"fsq_places"},
			[]string{"fsq_place_id", "name", "country", "locality", "category_label"},
			copySrc,
		)
		rowCount = n
		return copyErr
	})
	if err != nil {
		return rowCount, fmt.Errorf("copying rows from %s: %w", path, err)
	}
	if readErr != nil {
		return rowCount, fmt.Errorf("reading parquet rows from %s: %w", path, readErr)
	}
	return rowCount, nil
}
