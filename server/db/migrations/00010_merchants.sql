-- +goose Up

-- merchants is a materialized PROJECTION of merchants/seed.go's
-- merchantCategorySeed - never independently edited (see that file's doc
-- comment on PR-reviewed governance: a bad pattern silently miscategorizes
-- real money). Only rows for patterns that identify one specific real
-- merchant (the same test Fingerprint() already applies internally:
-- !CategoryWord && CleanName.Valid) - a CategoryWord pattern like "APTEKA"
-- must never get a row here, or it reproduces the exact "9 unrelated
-- pharmacies merged into one fake recurring payment" bug CategoryWord
-- itself was added to prevent, one layer up at the merchant-grouping
-- level. See payments.SyncMerchantCatalog, the sole writer of this table.
CREATE TABLE "merchants" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "pattern" varchar NOT NULL UNIQUE,
  "clean_name" varchar NOT NULL,
  "default_category" varchar NOT NULL REFERENCES "expense_categories"("name"),
  "is_generic" boolean NOT NULL DEFAULT false,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

-- Nullable, additive only - fingerprint stays the real clustering identity
-- (see payment_series.fingerprint); merchant_id is a grouping label
-- layered on top of it purely for the item-linking picker UI.
ALTER TABLE "payment_series"
  ADD COLUMN "merchant_id" uuid REFERENCES "merchants"("id") ON DELETE SET NULL;

CREATE INDEX "payment_series_merchant_id_idx" ON "payment_series" ("merchant_id");

-- +goose Down
ALTER TABLE "payment_series" DROP COLUMN "merchant_id";
DROP TABLE "merchants";
