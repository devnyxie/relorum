-- +goose Up

-- merchant_categories was a live-writable lookup table (see
-- 00007_merchant_categorization.sql), editable through an admin UI. That
-- turned out to be the wrong home for this data - a DB wipe would lose
-- anything added after the fact, and it split categorization rules across
-- two places (some in a migration, some in live DB rows). The full pattern
-- list is now a plain Go slice, server/merchant_categories_seed.go, edited
-- via pull request instead - see loadMerchantPatterns in
-- server/categorize.go. Nothing else has a foreign key into this table and
-- nothing else joins against it, so dropping it is safe.
DROP TABLE "merchant_categories";

-- +goose Down
CREATE TABLE "merchant_categories" (
  "id" uuid PRIMARY KEY NOT NULL,
  "pattern" varchar NOT NULL,
  "category" varchar NOT NULL,
  "clean_name" varchar,
  "priority" integer NOT NULL DEFAULT 0,
  "credit_debit" varchar,
  "created_at" timestamp NOT NULL
);

CREATE UNIQUE INDEX "merchant_categories_pattern_idx" ON "merchant_categories" ("pattern");
