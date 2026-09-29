-- Pulls one country's subset of Foursquare's open "FSQ OS Places" dataset
-- down to a local Parquet file. Maintainer-run, not part of the server -
-- see README.md in this directory for prerequisites and how to run this.
--
-- Requires a Places Portal personal access token (places.foursquare.com)
-- with the "OS Places" dataset enabled on the account - "OS Categories"
-- and "OS Places" are gated independently; a token can authenticate fine
-- and still show zero tables if only Categories was ever enabled. Set
-- FSQ_PLACES_TOKEN and FSQ_COUNTRY (ISO 3166-1 alpha-2, e.g. 'PL', 'CZ')
-- before running:
--   FSQ_COUNTRY=CZ FSQ_PLACES_TOKEN=... duckdb < extract.sql
--
-- locality is normalized here, not left raw and not left for query time -
-- confirmed against the real dataset that it arrives extremely messy for
-- the same city ("Wrocław", "Wrocław, Polska, Polska", "50-127 Wroclaw",
-- "Wrocław - Krzyki Gaj" all exist as distinct real rows). The matching
-- query in the app does an exact (lower-cased) locality match, so
-- unstripped noise here directly costs real matches later - this is a
-- deliberately conservative first pass (strip a leading postal code,
-- strip a trailing country-name suffix), not a claim of full
-- normalization.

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

-- Per-country trailing-noise variants to strip from locality after the
-- generic postal-code strip below (native name + common English/ISO
-- variants that show up as literal trailing junk in the source data).
-- Add a row here, not a new regex elsewhere, when a new country is added.
CREATE OR REPLACE TEMP TABLE country_locality_suffixes AS
SELECT * FROM (VALUES
  ('PL', 'Polska|POLAND'),
  ('CZ', 'Česko|Cesko|CZECHIA|CZECH REPUBLIC|ČR')
) AS t(country, suffix_alternation);

COPY (
  SELECT
    fsq_place_id,
    name,
    country,
    trim(
      regexp_replace(
        -- leading European postal code, e.g. "50-127 " (PL) or "110 00 " (CZ)
        regexp_replace(locality, '^\s*\d{2,3}[\s-]?\d{2,3}\s*', ''),
        '\s*,?\s*(' || (SELECT suffix_alternation FROM country_locality_suffixes WHERE country = getenv('FSQ_COUNTRY'))
          || ')\s*(,\s*(' || (SELECT suffix_alternation FROM country_locality_suffixes WHERE country = getenv('FSQ_COUNTRY')) || '))?\s*$',
        '', 'i'
      )
    ) AS locality,
    fsq_category_labels[1] AS category_label
  FROM places.datasets.places_os
  WHERE country = getenv('FSQ_COUNTRY') AND name IS NOT NULL
) TO 'fsq_places_extract.parquet' (FORMAT PARQUET);
