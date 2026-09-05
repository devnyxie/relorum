-- Pulls the Poland-filtered subset of Foursquare's open "FSQ OS Places"
-- dataset down to a local Parquet file. Maintainer-run, not part of the
-- server - see README.md in this directory for prerequisites and how to
-- run this.
--
-- Requires a Places Portal personal access token (places.foursquare.com)
-- with the "OS Places" dataset enabled on the account - "OS Categories"
-- and "OS Places" are gated independently; a token can authenticate fine
-- and still show zero tables if only Categories was ever enabled. Set it
-- as $FSQ_PLACES_TOKEN before running:
--   FSQ_PLACES_TOKEN=... duckdb < extract.sql
--
-- locality is normalized here, not left raw and not left for query time -
-- confirmed against the real dataset that it arrives extremely messy for
-- the same city ("Wrocław", "Wrocław, Polska, Polska", "50-127 Wroclaw",
-- "Wrocław - Krzyki Gaj" all exist as distinct real rows). The matching
-- query in the app does an exact (lower-cased) locality match, so
-- unstripped noise here directly costs real matches later - this is a
-- deliberately conservative first pass (strip a leading postal code,
-- strip a trailing ", Polska"/" Polska"/" POLAND" country suffix), not a
-- claim of full normalization.

INSTALL httpfs; LOAD httpfs;

-- Drop any existing iceberg secret first, persistent or session-scoped -
-- confirmed the hard way that a stale one from an earlier run can shadow
-- a freshly-issued token otherwise (DuckDB's secret manager persists
-- "PERSISTENT" secrets to ~/.duckdb/stored_secrets/ across sessions, so
-- CREATE OR REPLACE alone isn't always enough to guarantee only today's
-- token is in play).
DROP SECRET IF EXISTS iceberg_secret;

CREATE OR REPLACE PERSISTENT SECRET iceberg_secret (
  TYPE ICEBERG,
  TOKEN getenv('FSQ_PLACES_TOKEN')
);

ATTACH 'places' AS places (
  TYPE iceberg,
  SECRET iceberg_secret,
  ENDPOINT 'https://catalog.h3-hub.foursquare.com/iceberg'
);

COPY (
  SELECT
    fsq_place_id,
    name,
    trim(
      regexp_replace(
        regexp_replace(locality, '^\s*\d{2}-\d{3}\s*', ''),      -- leading Polish postal code, e.g. "50-127 "
        '\s*,?\s*(Polska|POLAND)\s*(,\s*(Polska|POLAND))?\s*$', '', 'i'  -- trailing country-name noise
      )
    ) AS locality,
    fsq_category_labels[1] AS category_label
  FROM places.datasets.places_os
  WHERE country = 'PL' AND name IS NOT NULL
) TO 'fsq_places_pl.parquet' (FORMAT PARQUET);
