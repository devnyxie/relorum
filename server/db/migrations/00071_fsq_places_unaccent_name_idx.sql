-- +goose Up

-- Bank text drops diacritics ("Klub Wedrowki") that place names keep
-- ("Wędrówki"), so names are matched unaccented, like localities already are.
DROP INDEX IF EXISTS "fsq_places_name_trgm_idx";
CREATE INDEX "fsq_places_name_trgm_idx" ON "fsq_places" USING gin (fsq_immutable_unaccent(lower("name")) gin_trgm_ops);

-- +goose Down
DROP INDEX IF EXISTS "fsq_places_name_trgm_idx";
CREATE INDEX "fsq_places_name_trgm_idx" ON "fsq_places" USING gin (lower("name") gin_trgm_ops);
