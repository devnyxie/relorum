package fsq

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/labstack/echo/v5"
	"github.com/parquet-go/parquet-go"
)

// DatasetURL is where `relorum import-places` downloads a country's place
// data: one Parquet file per country, made by db/fsq_import/extract.sql
// from Foursquare's open FSQ OS Places dataset (Apache 2.0).
var DatasetURL = func(country string) string {
	return "https://github.com/devnyxie/relorum/releases/download/places/places-" + strings.ToLower(country) + ".parquet"
}

var countryCode = regexp.MustCompile(`^[A-Z]{2}$`)

// NormalizeCountry turns "pl" into "PL", or errors for anything that isn't
// a two-letter country code.
func NormalizeCountry(s string) (string, error) {
	c := strings.ToUpper(strings.TrimSpace(s))
	if !countryCode.MatchString(c) {
		return "", fmt.Errorf("%q is not a two-letter country code, like pl", s)
	}
	return c, nil
}

var ErrNoDataset = errors.New("no place data is published for this country yet")

// Download fetches a country's place data into a temporary file. The
// caller removes it.
func Download(ctx context.Context, country string) (string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, DatasetURL(country), nil)
	if err != nil {
		return "", err
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("downloading place data: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return "", ErrNoDataset
	}
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("downloading place data: %s", resp.Status)
	}
	f, err := os.CreateTemp("", "places-*.parquet")
	if err != nil {
		return "", err
	}
	if _, err := io.Copy(f, resp.Body); err != nil {
		f.Close()
		os.Remove(f.Name())
		return "", fmt.Errorf("downloading place data: %w", err)
	}
	if err := f.Close(); err != nil {
		os.Remove(f.Name())
		return "", err
	}
	return f.Name(), nil
}

type placeRow struct {
	FsqPlaceID    string  `parquet:"fsq_place_id"`
	Name          string  `parquet:"name"`
	Country       string  `parquet:"country"`
	Locality      *string `parquet:"locality,optional"`
	CategoryLabel *string `parquet:"category_label,optional"`
}

const copyBatch = 2000

// Import replaces a country's place data with the rows in path, in one
// transaction: lookups keep the old data until it commits.
func (s *Service) Import(ctx context.Context, country, path string) (rows int64, err error) {
	f, err := os.Open(path)
	if err != nil {
		return 0, err
	}
	defer f.Close()
	// parquet-go panics on a malformed file instead of erroring.
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("%s is not a valid place data file: %v", path, r)
		}
	}()
	reader := parquet.NewGenericReader[placeRow](f)
	defer reader.Close()

	conn, err := s.DB.Conn(ctx)
	if err != nil {
		return 0, err
	}
	defer conn.Close()

	err = conn.Raw(func(driverConn any) error {
		pc := driverConn.(*stdlib.Conn).Conn()
		tx, err := pc.Begin(ctx)
		if err != nil {
			return err
		}
		defer tx.Rollback(ctx)

		// Rebuilding the trigram index once is far faster than updating it
		// per row.
		for _, stmt := range []string{
			`DROP INDEX IF EXISTS fsq_places_name_trgm_idx`,
			`DROP INDEX IF EXISTS fsq_places_locality_lower_idx`,
		} {
			if _, err := tx.Exec(ctx, stmt); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(ctx, `DELETE FROM place_datasets WHERE country = $1`, country); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO place_datasets (country) VALUES ($1)`, country); err != nil {
			return err
		}

		batch := make([]placeRow, copyBatch)
		i, n, done := 0, 0, false
		rows, err = tx.CopyFrom(ctx, pgx.Identifier{"fsq_places"},
			[]string{"fsq_place_id", "name", "country", "locality", "category_label"},
			pgx.CopyFromFunc(func() ([]any, error) {
				for i >= n {
					if done {
						return nil, nil
					}
					var rerr error
					n, rerr = reader.Read(batch)
					i = 0
					if rerr == io.EOF {
						done = true
					} else if rerr != nil {
						return nil, rerr
					}
					if n == 0 && done {
						return nil, nil
					}
				}
				r := batch[i]
				i++
				if r.Country != country {
					return nil, fmt.Errorf("the file has places in %s, not %s", r.Country, country)
				}
				return []any{r.FsqPlaceID, r.Name, country, r.Locality, r.CategoryLabel}, nil
			}))
		if err != nil {
			return err
		}
		if rows == 0 {
			return errors.New("the file has no places")
		}

		for _, stmt := range []string{
			`CREATE INDEX fsq_places_name_trgm_idx ON fsq_places USING gin (fsq_immutable_unaccent(lower(name)) gin_trgm_ops)`,
			`CREATE INDEX fsq_places_locality_lower_idx ON fsq_places (fsq_immutable_unaccent(lower(locality)))`,
		} {
			if _, err := tx.Exec(ctx, stmt); err != nil {
				return err
			}
		}
		return tx.Commit(ctx)
	})
	return rows, err
}

// Remove deletes a country's place data. Reports whether there was any.
func (s *Service) Remove(country string) (bool, error) {
	res, err := s.DB.Exec(`DELETE FROM place_datasets WHERE country = $1`, country)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n > 0, err
}

type Dataset struct {
	Country    string    `json:"country"`
	Places     int64     `json:"places"`
	ImportedAt time.Time `json:"imported_at"`
}

func (s *Service) Datasets() ([]Dataset, error) {
	rows, err := s.DB.Query(`
		SELECT d.country, count(p.fsq_place_id), d.imported_at
		FROM place_datasets d
		LEFT JOIN fsq_places p ON p.country = d.country
		GROUP BY d.country, d.imported_at
		ORDER BY d.country`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Dataset{}
	for rows.Next() {
		var d Dataset
		if err := rows.Scan(&d.Country, &d.Places, &d.ImportedAt); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (s *Service) ListDatasets(c *echo.Context) error {
	datasets, err := s.Datasets()
	if err != nil {
		return c.JSON(500, map[string]string{"error": "Couldn't load place data"})
	}
	return c.JSON(200, datasets)
}
