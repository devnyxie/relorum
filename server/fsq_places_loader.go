package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"log"
	"os"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/parquet-go/parquet-go"
)

// fsqPlacesParquetPath is where server/db/fsq_import/extract.sql writes its
// output - relative to the server binary's working directory, the same
// CWD-relative convention goose.Up(db, "db/migrations") already uses (see
// App.init in server/main.go).
const fsqPlacesParquetPath = "db/fsq_import/fsq_places_pl.parquet"

// fsqPlacesBatchSize bounds how many rows are held in memory at once while
// streaming the ~1.5M-row Parquet file into Postgres - small enough that
// memory use stays flat regardless of file size, large enough to keep the
// number of Read calls reasonable.
const fsqPlacesBatchSize = 2000

// fsqPlaceParquetRow mirrors the four columns server/db/fsq_import/extract.sql
// writes (see that file) - a locality/category_label that's a real Parquet
// NULL (not just an empty string) becomes a nil pointer here, which maps to
// SQL NULL below, matching the nullable columns in
// server/db/migrations/00007_fsq_places.sql.
type fsqPlaceParquetRow struct {
	FsqPlaceID    string  `parquet:"fsq_place_id"`
	Name          string  `parquet:"name"`
	Locality      *string `parquet:"locality,optional"`
	CategoryLabel *string `parquet:"category_label,optional"`
}

// autoLoadFSQPlacesIfEmpty populates fsq_places from the local Parquet
// extract the first time the server boots against a database where it's
// empty - most commonly right after a migration reset, since fsq_places is
// bulk reference data no migration seeds. Every subsequent restart is a
// single COUNT(*) and a no-op, so this never slows down a normal air
// hot-reload cycle. Entirely best-effort: any failure (missing file,
// corrupt Parquet, DB error) logs a warning and leaves the server running
// exactly as it would have before this existed - the Foursquare fallback
// (server/places_lookup.go) just returns no matches until a maintainer
// re-runs extract.sql and restarts, same posture as
// NewEnableBankingClientFromEnv's own optional-init failure a few lines up
// in this same App.init().
func (a *App) autoLoadFSQPlacesIfEmpty() {
	if !a.FSQFallbackEnabled {
		return
	}

	var count int
	if err := a.DB.QueryRow(`SELECT count(*) FROM fsq_places`).Scan(&count); err != nil {
		log.Printf("fsq_places auto-load: could not check row count: %v", err)
		return
	}
	if count > 0 {
		return
	}

	f, err := os.Open(fsqPlacesParquetPath)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			log.Printf(
				"fsq_places is empty and no local dataset found at %s - the Foursquare fallback will return no matches until a maintainer re-runs server/db/fsq_import/extract.sql and restarts the server",
				fsqPlacesParquetPath,
			)
			return
		}
		log.Printf("fsq_places auto-load: error opening %s: %v", fsqPlacesParquetPath, err)
		return
	}
	defer f.Close()

	rowCount, err := loadFSQPlacesFromParquet(a.DB, f)
	if err != nil {
		log.Printf("fsq_places auto-load: %v", err)
		return
	}
	log.Printf("fsq_places auto-load: loaded %d rows from %s", rowCount, fsqPlacesParquetPath)
}

// loadFSQPlacesFromParquet drops fsq_places' two indexes, truncates it,
// bulk-copies every row from the Parquet file via Postgres' binary copy
// protocol (pgx.Conn.CopyFrom - dramatically faster than row-by-row INSERT
// for a table this size), then rebuilds the indexes. The index
// rebuild happens in a deferred step regardless of whether the copy itself
// succeeds, so a failed load never permanently leaves the table without
// them. Recovers from a panic (parquet.NewGenericReader panics rather than
// returning an error on a malformed file) and reports it as a normal error
// instead, so a corrupt dataset can never take the caller down with it.
func loadFSQPlacesFromParquet(db *sql.DB, f *os.File) (rowCount int64, err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("panic reading %s: %v", f.Name(), r)
		}
	}()

	pr := parquet.NewGenericReader[fsqPlaceParquetRow](f)
	defer pr.Close()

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
		return []any{row.FsqPlaceID, row.Name, locality, category}, nil
	})

	err = sqlConn.Raw(func(driverConn any) error {
		conn, ok := driverConn.(*stdlib.Conn)
		if !ok {
			return fmt.Errorf("unexpected driver connection type %T", driverConn)
		}
		n, copyErr := conn.Conn().CopyFrom(
			ctx,
			pgx.Identifier{"fsq_places"},
			[]string{"fsq_place_id", "name", "locality", "category_label"},
			copySrc,
		)
		rowCount = n
		return copyErr
	})
	if err != nil {
		return rowCount, fmt.Errorf("copying rows: %w", err)
	}
	if readErr != nil {
		return rowCount, fmt.Errorf("reading parquet rows: %w", readErr)
	}
	return rowCount, nil
}
