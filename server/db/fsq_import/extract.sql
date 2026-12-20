-- Cuts one FSQ OS Places release into a file per country of countries.csv.
-- Run by build.sh, which sets FSQ_RELEASE_DIR, FSQ_COUNTRIES and FSQ_OUT.
--
-- Lookups match locality exactly (after folding), so it is cleaned here:
-- the source holds "00100 Roma", "Vienna, Austria", "Tortona (AL)" and
-- "Praha 2" for places that bank statements just call Roma, Vienna,
-- Tortona and Praha.

CREATE TEMP TABLE countries AS
SELECT code, locality_suffixes FROM read_csv(getenv('FSQ_COUNTRIES'));

CREATE TEMP TABLE places AS
WITH raw AS (
  SELECT p.fsq_place_id, p.name, p.country, c.locality_suffixes,
         p.fsq_category_labels[1] AS category_label,
         -- region or country after a comma, then an Italian province code
         trim(regexp_replace(split_part(p.locality, ',', 1), '\s*\([A-Za-z]{2}\)\s*$', '')) AS l
  FROM read_parquet(getenv('FSQ_RELEASE_DIR') || '/*.parquet') p
  JOIN countries c ON c.code = p.country
  -- every unresolved flag (closed, duplicate, doesnt_exist, ...) marks a
  -- place that isn't a real, open merchant
  WHERE p.name IS NOT NULL AND p.date_closed IS NULL AND len(coalesce(p.unresolved_flags, [])) = 0
), unpostcoded AS (
  SELECT * REPLACE (
    trim(regexp_replace(
      -- leading postal code: "50-127 ", "110 00 ", "LV-1050 ", "28050 - ", "1012 AB "
      regexp_replace(l, '^([A-Z]{1,2}-)?\d{2,5}([ -]?\d{2,3}|\s?[A-Z]{2})?(\s*-\s*|\s+|$)', ''),
      -- trailing country name without a comma: "Wrocław Polska"
      '^(.+?)\s+(' || locality_suffixes || ')$', '\1', 'i')) AS l
  )
  FROM raw
), cleaned AS (
  SELECT fsq_place_id, name, country, category_label,
         CASE WHEN regexp_matches(l, '\pL') THEN l END AS locality
  FROM unpostcoded
)
SELECT * FROM cleaned;

-- "Praha 2", "Dublin 6W", "Paris 12eme Arrondissement" -> the city, only where the bare name is itself a locality, so
-- a village like "Mila 23" keeps its number.
UPDATE places p SET locality = d.base
FROM (
  SELECT DISTINCT country, locality, regexp_extract(locality, '(?i)^(.*\pL)\s+\d{1,2}\pL{0,3}(\s+arrondissement)?$', 1) AS base
  FROM places
  WHERE regexp_matches(locality, '(?i)^.*\pL\s+\d{1,2}\pL{0,3}(\s+arrondissement)?$')
) d
WHERE p.country = d.country AND p.locality = d.locality
  AND EXISTS (SELECT 1 FROM places b WHERE b.country = d.country AND b.locality = d.base);

COPY (SELECT fsq_place_id, name, country, locality, category_label FROM places ORDER BY country, locality, name)
TO (getenv('FSQ_OUT')) (FORMAT parquet, COMPRESSION zstd, PARTITION_BY (country), WRITE_PARTITION_COLUMNS true);
