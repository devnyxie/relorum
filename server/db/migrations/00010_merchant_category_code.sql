-- +goose Up
-- Not currently populated by Erste (confirmed null across every field in a
-- real 50-transaction response) - added ahead of use so a future sync (from
-- Erste or a different bank that does send it) doesn't need a migration
-- before the value can be stored. See server/categorize.go for where this
-- would plug into categorization once real data shows up.
ALTER TABLE "bank_transactions" ADD COLUMN "merchant_category_code" varchar;

-- +goose Down
ALTER TABLE "bank_transactions" DROP COLUMN "merchant_category_code";
