-- +goose Up

-- merchants previously had exactly one identity source (a PR-reviewed
-- seed.go pattern). It now has two: a seed.go pattern, or a Foursquare
-- Places id (fsq_place_id) for a merchant discovered dynamically through
-- the FSQ fallback (see fsq.Service.CategorizeWithFallback,
-- GetOrCreateMerchantByFSQPlace) - so pattern must become nullable, and
-- exactly one of the two columns must be set per row.
--
-- fsq_place_id is deliberately NOT a foreign key to fsq_places: that table
-- gets truncated and reloaded wholesale on a dataset refresh
-- (db/fsq_import/README.md's documented `TRUNCATE fsq_places` step), and a
-- hard FK would make that fail once any merchants row references it. The
-- CHECK below is the invariant that actually matters here.
ALTER TABLE "merchants"
  ALTER COLUMN "pattern" DROP NOT NULL,
  ADD COLUMN "fsq_place_id" varchar UNIQUE,
  ADD CONSTRAINT "merchants_one_identity_source"
    CHECK (("pattern" IS NOT NULL) <> ("fsq_place_id" IS NOT NULL));

-- Nullable cache column, sibling to the fingerprint/clean_merchant_name/
-- category_generic columns already written per-row by the same
-- categorization call - set whenever CategorizeWithFallback resolves an
-- unambiguous FSQ place, so ReconcileSeries can carry merchant grouping
-- through without re-running the Places lookup.
ALTER TABLE "bank_transactions"
  ADD COLUMN "merchant_id" uuid REFERENCES "merchants"("id") ON DELETE SET NULL;

CREATE INDEX "bank_transactions_merchant_id_idx" ON "bank_transactions" ("merchant_id");

-- +goose Down
ALTER TABLE "bank_transactions" DROP COLUMN "merchant_id";
ALTER TABLE "merchants"
  DROP CONSTRAINT "merchants_one_identity_source",
  DROP COLUMN "fsq_place_id",
  ALTER COLUMN "pattern" SET NOT NULL;
