-- +goose Up
-- ATM withdrawals and cash deposits were "Other". They buy nothing: they
-- move money between the bank and cash, and Flexible settles them against
-- the cash balance the user states (server/flexible/moves.go). So they get
-- their own category. The user's own choice of category stands.
INSERT INTO "expense_categories" ("name", "sort_order") VALUES ('Cash', 16);

CREATE TEMP TABLE "cash_merchants" ON COMMIT DROP AS
  SELECT "id", "pattern" FROM "merchants"
  WHERE "pattern" IN ('WYPŁATA Z BANKOMATU', 'WPŁATA WE WPŁATOMACIE');
CREATE TEMP TABLE "cash_transactions" ON COMMIT DROP AS
  SELECT t."id" FROM "transactions" t
  WHERE t."merchant_id" IN (SELECT "id" FROM "cash_merchants")
     OR t."fingerprint" IN (SELECT "pattern" FROM "cash_merchants");

UPDATE "transactions" SET "category" = 'Cash'
  WHERE "category" = 'Other' AND "category_source" = 'auto'
    AND "id" IN (SELECT "id" FROM "cash_transactions");
UPDATE "transactions" SET "auto_category" = 'Cash'
  WHERE "auto_category" = 'Other' AND "id" IN (SELECT "id" FROM "cash_transactions");

-- The boot-time catalog sync rewrites this from seed.go as well.
UPDATE "merchants" SET "default_category" = 'Cash' WHERE "id" IN (SELECT "id" FROM "cash_merchants");

-- +goose Down
UPDATE "transactions" SET "category" = 'Other' WHERE "category" = 'Cash';
UPDATE "transactions" SET "auto_category" = 'Other' WHERE "auto_category" = 'Cash';
UPDATE "label_rules" SET "category" = 'Other' WHERE "category" = 'Cash';
UPDATE "label_batches" SET "rule_prev_category" = 'Other' WHERE "rule_prev_category" = 'Cash';
UPDATE "label_batch_rows" SET "prev_category" = 'Other' WHERE "prev_category" = 'Cash';
UPDATE "category_corrections" SET "category" = 'Other' WHERE "category" = 'Cash';
UPDATE "transaction_reports" SET "suggested_category" = 'Other' WHERE "suggested_category" = 'Cash';
UPDATE "merchants" SET "default_category" = 'Other' WHERE "default_category" = 'Cash';
DELETE FROM "expense_categories" WHERE "name" = 'Cash';
