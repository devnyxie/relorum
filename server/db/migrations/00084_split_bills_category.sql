-- +goose Up
-- "Bills & Subscriptions" mixed rent and utilities with digital services, so
-- the spending chart showed one slice that was almost all rent. It becomes
-- "Bills" (housing, utilities, telecom, insurance) and "Subscriptions"
-- (digital services and memberships, streaming included, which leaves
-- Entertainment for going out and one-off purchases). "Gifts & Donations"
-- is new: money spent on others had no category at all.
--
-- A row moves to Subscriptions when its merchant is one merchants/seed.go
-- now files there, otherwise to Bills, the larger half; that holds for the
-- user's own labels too, which can't be told apart any better here.
-- PayPro is a payment gateway, not a bill (it fronts games, shops,
-- refunds), so its automatic rows become Other and generic, like Autopay.
-- transaction_reports.category stays a point-in-time snapshot (00018).
INSERT INTO "expense_categories" ("name", "sort_order") VALUES
  ('Bills', 13),
  ('Subscriptions', 14),
  ('Gifts & Donations', 15);

-- A bank row names its merchant by fingerprint (the seed pattern), and only
-- sometimes by merchant_id as well.
CREATE TEMP TABLE "subscription_merchants" ON COMMIT DROP AS
  SELECT "id", "pattern" FROM "merchants"
  WHERE "pattern" IN ('CLOUDFLARE', 'UBER ONE', 'NETFLIX', 'SPOTIFY', 'HBOMAX', 'HBO MAX');
CREATE TEMP TABLE "subscription_transactions" ON COMMIT DROP AS
  SELECT t."id" FROM "transactions" t
  WHERE t."merchant_id" IN (SELECT "id" FROM "subscription_merchants")
     OR t."fingerprint" IN (SELECT "pattern" FROM "subscription_merchants");
CREATE TEMP TABLE "paypro_transactions" ON COMMIT DROP AS
  SELECT t."id" FROM "transactions" t LEFT JOIN "merchants" m ON m."id" = t."merchant_id"
  WHERE t."fingerprint" = 'PAYPRO' OR m."pattern" = 'PAYPRO';

UPDATE "transactions" SET "category" = CASE
    WHEN "id" IN (SELECT "id" FROM "subscription_transactions") THEN 'Subscriptions'
    ELSE 'Bills' END
  WHERE "category" = 'Bills & Subscriptions';
UPDATE "transactions" SET "auto_category" = CASE
    WHEN "id" IN (SELECT "id" FROM "subscription_transactions") THEN 'Subscriptions'
    ELSE 'Bills' END
  WHERE "auto_category" = 'Bills & Subscriptions';

-- Streaming the categorizer had filed under Entertainment; the user's own
-- choice of Entertainment stands.
UPDATE "transactions" SET "category" = 'Subscriptions'
  WHERE "category" = 'Entertainment' AND "category_source" = 'auto'
    AND "id" IN (SELECT "id" FROM "subscription_transactions");
UPDATE "transactions" SET "auto_category" = 'Subscriptions'
  WHERE "auto_category" = 'Entertainment'
    AND "id" IN (SELECT "id" FROM "subscription_transactions");

UPDATE "transactions" SET "category" = 'Other', "category_generic" = true
  WHERE "category_source" = 'auto' AND "category" = 'Bills'
    AND "id" IN (SELECT "id" FROM "paypro_transactions");
UPDATE "transactions" SET "auto_category" = 'Other'
  WHERE "auto_category" = 'Bills' AND "id" IN (SELECT "id" FROM "paypro_transactions");

UPDATE "label_rules" SET "category" = CASE
    WHEN "merchant_id" IN (SELECT "id" FROM "subscription_merchants")
      OR "payee_fingerprint" IN (SELECT "pattern" FROM "subscription_merchants") THEN 'Subscriptions'
    ELSE 'Bills' END
  WHERE "category" = 'Bills & Subscriptions';
UPDATE "label_batches" SET "rule_prev_category" = 'Bills' WHERE "rule_prev_category" = 'Bills & Subscriptions';
UPDATE "label_batch_rows" SET "prev_category" = 'Bills' WHERE "prev_category" = 'Bills & Subscriptions';
UPDATE "category_corrections" SET "category" = 'Bills' WHERE "category" = 'Bills & Subscriptions';
UPDATE "transaction_reports" SET "suggested_category" = 'Bills' WHERE "suggested_category" = 'Bills & Subscriptions';

-- The boot-time catalog sync rewrites these from seed.go as well; they
-- only need a valid name before the old one goes.
UPDATE "merchants" SET "default_category" = 'Subscriptions'
  WHERE "id" IN (SELECT "id" FROM "subscription_merchants");
UPDATE "merchants" SET "default_category" = 'Other', "is_generic" = true WHERE "pattern" = 'PAYPRO';
UPDATE "merchants" SET "default_category" = 'Bills' WHERE "default_category" = 'Bills & Subscriptions';

DELETE FROM "expense_categories" WHERE "name" = 'Bills & Subscriptions';

-- +goose Down
INSERT INTO "expense_categories" ("name", "sort_order") VALUES ('Bills & Subscriptions', 4);

UPDATE "transactions" SET "category" = 'Bills & Subscriptions' WHERE "category" IN ('Bills', 'Subscriptions');
UPDATE "transactions" SET "auto_category" = 'Bills & Subscriptions' WHERE "auto_category" IN ('Bills', 'Subscriptions');
UPDATE "transactions" SET "category" = 'Other' WHERE "category" = 'Gifts & Donations';
UPDATE "transactions" SET "auto_category" = 'Other' WHERE "auto_category" = 'Gifts & Donations';
UPDATE "label_rules" SET "category" = 'Bills & Subscriptions' WHERE "category" IN ('Bills', 'Subscriptions');
UPDATE "label_rules" SET "category" = 'Other' WHERE "category" = 'Gifts & Donations';
UPDATE "label_batches" SET "rule_prev_category" = 'Bills & Subscriptions' WHERE "rule_prev_category" IN ('Bills', 'Subscriptions');
UPDATE "label_batches" SET "rule_prev_category" = 'Other' WHERE "rule_prev_category" = 'Gifts & Donations';
UPDATE "label_batch_rows" SET "prev_category" = 'Bills & Subscriptions' WHERE "prev_category" IN ('Bills', 'Subscriptions');
UPDATE "label_batch_rows" SET "prev_category" = 'Other' WHERE "prev_category" = 'Gifts & Donations';
UPDATE "category_corrections" SET "category" = 'Bills & Subscriptions' WHERE "category" IN ('Bills', 'Subscriptions');
UPDATE "category_corrections" SET "category" = 'Other' WHERE "category" = 'Gifts & Donations';
UPDATE "transaction_reports" SET "suggested_category" = 'Bills & Subscriptions' WHERE "suggested_category" IN ('Bills', 'Subscriptions');
UPDATE "transaction_reports" SET "suggested_category" = 'Other' WHERE "suggested_category" = 'Gifts & Donations';
UPDATE "merchants" SET "default_category" = 'Bills & Subscriptions' WHERE "default_category" IN ('Bills', 'Subscriptions');

DELETE FROM "expense_categories" WHERE "name" IN ('Bills', 'Subscriptions', 'Gifts & Donations');
