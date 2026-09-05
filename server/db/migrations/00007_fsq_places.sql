-- +goose Up

-- fsq_places is a local, Poland-filtered subset of Foursquare's
-- open-sourced Places dataset (Apache 2.0, "FSQ OS Places"), imported by
-- the maintainer-run scripts in server/db/fsq_import/ - never populated by
-- the running server itself. It exists to give categorize.go's Foursquare
-- fallback (see server/places_lookup.go and
-- docs/ideas/foursquare-places-categorization.md) a free, local, no-rate-
-- limit lookup for merchant name + city -> category, instead of calling
-- Foursquare's metered hosted API per transaction.
--
-- Deliberately narrow: only the columns the fallback's matching query
-- actually needs. category_label holds just the first (most specific)
-- breadcrumb from the source's fsq_category_labels array (e.g. "Dining and
-- Drinking > Restaurant > Izakaya Restaurant") - the array itself, lat/lng,
-- address, region, phone, etc. are all dropped at import time.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE TABLE "fsq_places" (
  "fsq_place_id"   varchar PRIMARY KEY,
  "name"           varchar NOT NULL,
  "locality"       varchar,
  "category_label" varchar
);

-- fsq_immutable_unaccent: unaccent(text) is STABLE, not IMMUTABLE (its
-- output depends on the configured text search dictionary), so Postgres
-- refuses to index it directly. This is the standard wrapper trick -
-- pinning the dictionary explicitly makes it safe to mark IMMUTABLE in
-- practice. The dictionary name must be schema-qualified
-- ('public.unaccent', not just 'unaccent') - an index expression evaluates
-- without relying on session search_path (a real Postgres immutability
-- safeguard), so an unqualified name that resolves fine interactively fails
-- specifically when planned into an index. Needed because fsq_places.locality
-- carries real Polish diacritics ("Wrocław") while extracted bank-
-- description city tokens are plain ASCII ("Wroclaw") - an exact
-- lower(locality) = lower($city) match would otherwise silently return zero
-- rows for every Polish city with a diacritic.
CREATE OR REPLACE FUNCTION fsq_immutable_unaccent(text) RETURNS text AS
$$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$ LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT;

-- word_similarity()/<% (not plain similarity()/%) is the matching operator
-- this table is built for - a short extracted merchant fragment
-- ("IZAKAYA") scores far higher via word_similarity against the real full
-- name ("Izakaya Ramen Bar") than via similarity(), which penalizes it for
-- words the fragment never claimed to include. The GIN trigram index still
-- accelerates both operators the same way.
CREATE INDEX "fsq_places_name_trgm_idx" ON "fsq_places" USING gin (lower("name") gin_trgm_ops);
CREATE INDEX "fsq_places_locality_lower_idx" ON "fsq_places" (fsq_immutable_unaccent(lower("locality")));

-- +goose Down
DROP TABLE "fsq_places";
DROP FUNCTION IF EXISTS fsq_immutable_unaccent(text);
DROP EXTENSION IF EXISTS unaccent;
DROP EXTENSION IF EXISTS pg_trgm;
