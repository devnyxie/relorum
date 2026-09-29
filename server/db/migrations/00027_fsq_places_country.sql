-- +goose Up

-- fsq_places started Poland-only (see 00007_fsq_places.sql); adding a
-- second country (Czechia) means rows from different countries now share
-- one table, so "country" has to become real relational data rather than
-- an implicit property of "the whole table". Every consumer that treated
-- the table as one country - the loader, the nationwide fallback query in
-- server/fsq/places_lookup.go - is updated alongside this migration to
-- scope by it.
ALTER TABLE "fsq_places" ADD COLUMN "country" varchar(2) NOT NULL DEFAULT 'PL';
ALTER TABLE "fsq_places" ALTER COLUMN "country" DROP DEFAULT;

-- Backs the nationwide fallback query (WHERE country = $1 AND ...), run
-- alongside the existing name-trigram GIN index as a bitmap AND rather
-- than folded into one composite index - gin_trgm_ops is single-column,
-- it can't natively mix with a plain equality column.
CREATE INDEX "fsq_places_country_idx" ON "fsq_places" ("country");

-- +goose Down
DROP INDEX IF EXISTS "fsq_places_country_idx";
ALTER TABLE "fsq_places" DROP COLUMN "country";
