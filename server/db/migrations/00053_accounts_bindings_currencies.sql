-- +goose Up

-- A bank account outlives its connection: a connection is access to it, the
-- account is the user's own. Disconnecting deletes the transactions (the bank
-- package does that explicitly) but keeps the account, so a reconnect lands
-- back on it - its recurring bills and the items following them intact.
ALTER TABLE "bank_accounts" ALTER COLUMN "connection_id" DROP NOT NULL;
ALTER TABLE "bank_accounts" DROP CONSTRAINT "bank_accounts_connection_fkey";
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_connection_fkey"
  FOREIGN KEY ("connection_id", "user_id") REFERENCES "bank_connections" ("id", "user_id") ON DELETE SET NULL ("connection_id");
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE;

-- The user's own name for a bank ("Dad's Revolut"), shown in place of the
-- bank's when two banks need telling apart.
ALTER TABLE "bank_connections" ADD COLUMN "custom_name" text
  CHECK ("custom_name" IS NULL OR (char_length("custom_name") BETWEEN 1 AND 40 AND "custom_name" = btrim("custom_name")));

-- A recurring payment belongs to one account: two people paying the same
-- plan from their own accounts are two bills.
ALTER TABLE "payment_series" ADD COLUMN "account_id" uuid REFERENCES "bank_accounts" ("id") ON DELETE CASCADE;

UPDATE "payment_series" ps SET "account_id" = (
  SELECT t."account_id" FROM "bank_transactions" t WHERE t."series_id" = ps."id"
  GROUP BY t."account_id" ORDER BY count(*) DESC, t."account_id" LIMIT 1);

-- A series whose charges came from several accounts keeps its id (and any
-- decision or item on it) on its main account; each other account's charges
-- move to a new series of their own.
CREATE TEMP TABLE "series_splits" ON COMMIT DROP AS
SELECT DISTINCT t."series_id" AS "old_id", t."account_id", gen_random_uuid() AS "new_id"
FROM "bank_transactions" t JOIN "payment_series" ps ON ps."id" = t."series_id"
WHERE t."account_id" <> ps."account_id";

INSERT INTO "payment_series"
  ("id", "user_id", "fingerprint", "direction", "currency", "amount_mean", "amount_stddev",
   "occurrence_count", "first_seen", "last_seen", "confidence", "status", "merchant_id", "account_id")
SELECT s."new_id", ps."user_id", ps."fingerprint", ps."direction", ps."currency", ps."amount_mean", 0,
       1, ps."first_seen", ps."last_seen", ps."confidence", 'open', ps."merchant_id", s."account_id"
FROM "series_splits" s JOIN "payment_series" ps ON ps."id" = s."old_id";

UPDATE "bank_transactions" t SET "series_id" = s."new_id"
FROM "series_splits" s WHERE t."series_id" = s."old_id" AND t."account_id" = s."account_id";

-- Aggregates of every series from its charges, now that membership moved.
UPDATE "payment_series" ps SET
  "occurrence_count" = a."n", "amount_mean" = a."mean", "amount_stddev" = a."stddev",
  "first_seen" = a."first", "last_seen" = a."last",
  "avg_interval_days" = CASE WHEN a."n" > 1 THEN (a."last" - a."first")::numeric / (a."n" - 1) END
FROM (
  SELECT "series_id", count(*) AS "n", avg(abs("amount")) AS "mean", coalesce(stddev_pop(abs("amount")), 0) AS "stddev",
         min("booking_date") AS "first", max("booking_date") AS "last"
  FROM "bank_transactions" WHERE "series_id" IS NOT NULL AND "booking_date" IS NOT NULL GROUP BY "series_id"
) a WHERE a."series_id" = ps."id";

-- A series with no charges left has no account to belong to. An item that
-- followed it keeps its history; it just stops following a bill that no
-- longer charges.
DELETE FROM "payment_series" WHERE "account_id" IS NULL;
ALTER TABLE "payment_series" ALTER COLUMN "account_id" SET NOT NULL;

DROP INDEX "payment_series_lookup_idx";
CREATE INDEX "payment_series_lookup_idx" ON "payment_series" ("account_id", "fingerprint", "currency", "direction");

-- ps.* expands when the view is made; remade so it carries account_id.
DROP VIEW "payment_series_resolved";
CREATE VIEW "payment_series_resolved" AS
SELECT
  ps.*,
  COALESCE(NULLIF(ps.clean_name, ''), rep.display_name, '') AS resolved_name,
  COALESCE(NULLIF(ps.category, ''), rep.category, '') AS resolved_category
FROM payment_series ps
LEFT JOIN LATERAL (
  SELECT COALESCE(NULLIF(t.clean_merchant_name, ''), t.counterparty_name, '') AS display_name, t.category
  FROM bank_transactions t
  WHERE t.series_id = ps.id
  ORDER BY t.booking_date DESC NULLS LAST
  LIMIT 1
) rep ON true;

-- A shop rule may be scoped to one account (one person's groceries); none
-- means every account. A bill rule's account is its series'.
ALTER TABLE "item_rules" ADD COLUMN "account_id" uuid REFERENCES "bank_accounts" ("id") ON DELETE CASCADE;
ALTER TABLE "item_rules" ADD CONSTRAINT "item_rules_account_check" CHECK ("kind" = 'merchant' OR "account_id" IS NULL);
DROP INDEX "item_rules_merchant_idx";
CREATE UNIQUE INDEX "item_rules_merchant_idx" ON "item_rules" ("user_id", "merchant_id", "account_id") NULLS NOT DISTINCT
  WHERE "merchant_id" IS NOT NULL;

-- Money keeps its own currency: an item is priced in its bank account's
-- currency (manual ones in the user's), each entry in its charge's, a goal in
-- the currency it was set in. Totals convert for display.
ALTER TABLE "tracked_items" ADD COLUMN "currency" varchar(3) REFERENCES "currencies" ("code");
UPDATE "tracked_items" ti SET "currency" = COALESCE(
  (SELECT ps."currency" FROM "item_rules" r JOIN "payment_series" ps ON ps."id" = r."series_id" WHERE r."item_id" = ti."id" LIMIT 1),
  (SELECT u."currency" FROM "users" u WHERE u."id" = ti."user_id"));
ALTER TABLE "tracked_items" ALTER COLUMN "currency" SET NOT NULL;

CREATE OR REPLACE VIEW "tracked_items_full" AS
SELECT
  ti.id, ti.user_id, ti.name, ti.type, ti.page, ti.price, ti.created_at,
  cs.interval_days AS cadence_interval_days,
  cs.last_logged AS cadence_last_logged,
  cs.predicted_next AS cadence_predicted_next,
  sp.interval_min_days,
  sp.interval_max_days,
  sp.last_logged AS stock_last_logged,
  sp.predicted_next AS stock_predicted_next,
  ti.icon_key, ti.custom_icon_id,
  ti.planning_visibility,
  ti.last_viewed_at,
  ti.pinned_at,
  ti.currency
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;

ALTER TABLE "item_events" ADD COLUMN "currency" varchar(3) REFERENCES "currencies" ("code");
UPDATE "item_events" e SET "currency" = COALESCE(
  (SELECT t."currency" FROM "bank_transactions" t WHERE t."id" = e."transaction_id"),
  (SELECT ti."currency" FROM "tracked_items" ti WHERE ti."id" = e."item_id"));
ALTER TABLE "item_events" ALTER COLUMN "currency" SET NOT NULL;

ALTER TABLE "goals" ADD COLUMN "currency" varchar(3) REFERENCES "currencies" ("code");
UPDATE "goals" g SET "currency" = (SELECT u."currency" FROM "users" u WHERE u."id" = g."user_id");
ALTER TABLE "goals" ALTER COLUMN "currency" SET NOT NULL;

-- Unless an insert says otherwise (the bank paths always do), money is in
-- the user's currency, and an item's entry in the item's.
-- +goose StatementBegin
CREATE FUNCTION "currency_default_from_user"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."currency" IS NULL THEN
    SELECT u."currency" INTO NEW."currency" FROM "users" u WHERE u."id" = NEW."user_id";
  END IF;
  RETURN NEW;
END $$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE FUNCTION "currency_default_from_item"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."currency" IS NULL THEN
    SELECT ti."currency" INTO NEW."currency" FROM "tracked_items" ti WHERE ti."id" = NEW."item_id";
  END IF;
  RETURN NEW;
END $$;
-- +goose StatementEnd
CREATE TRIGGER "tracked_items_currency_default" BEFORE INSERT ON "tracked_items"
  FOR EACH ROW EXECUTE FUNCTION "currency_default_from_user"();
CREATE TRIGGER "goals_currency_default" BEFORE INSERT ON "goals"
  FOR EACH ROW EXECUTE FUNCTION "currency_default_from_user"();
CREATE TRIGGER "item_events_currency_default" BEFORE INSERT ON "item_events"
  FOR EACH ROW EXECUTE FUNCTION "currency_default_from_item"();

-- +goose Down

DROP TRIGGER "item_events_currency_default" ON "item_events";
DROP TRIGGER "goals_currency_default" ON "goals";
DROP TRIGGER "tracked_items_currency_default" ON "tracked_items";
DROP FUNCTION "currency_default_from_item"();
DROP FUNCTION "currency_default_from_user"();
ALTER TABLE "goals" DROP COLUMN "currency";
ALTER TABLE "item_events" DROP COLUMN "currency";
DROP VIEW "tracked_items_full";
CREATE VIEW "tracked_items_full" AS
SELECT
  ti.id, ti.user_id, ti.name, ti.type, ti.page, ti.price, ti.created_at,
  cs.interval_days AS cadence_interval_days,
  cs.last_logged AS cadence_last_logged,
  cs.predicted_next AS cadence_predicted_next,
  sp.interval_min_days,
  sp.interval_max_days,
  sp.last_logged AS stock_last_logged,
  sp.predicted_next AS stock_predicted_next,
  ti.icon_key, ti.custom_icon_id,
  ti.planning_visibility,
  ti.last_viewed_at,
  ti.pinned_at
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;
ALTER TABLE "tracked_items" DROP COLUMN "currency";
DROP INDEX "item_rules_merchant_idx";
CREATE UNIQUE INDEX "item_rules_merchant_idx" ON "item_rules" ("user_id", "merchant_id") WHERE "merchant_id" IS NOT NULL;
ALTER TABLE "item_rules" DROP CONSTRAINT "item_rules_account_check";
ALTER TABLE "item_rules" DROP COLUMN "account_id";
DROP INDEX "payment_series_lookup_idx";
CREATE INDEX "payment_series_lookup_idx" ON "payment_series" ("user_id", "fingerprint", "currency", "direction");
DROP VIEW "payment_series_resolved";
ALTER TABLE "payment_series" DROP COLUMN "account_id";
CREATE VIEW "payment_series_resolved" AS
SELECT
  ps.*,
  COALESCE(NULLIF(ps.clean_name, ''), rep.display_name, '') AS resolved_name,
  COALESCE(NULLIF(ps.category, ''), rep.category, '') AS resolved_category
FROM payment_series ps
LEFT JOIN LATERAL (
  SELECT COALESCE(NULLIF(t.clean_merchant_name, ''), t.counterparty_name, '') AS display_name, t.category
  FROM bank_transactions t
  WHERE t.series_id = ps.id
  ORDER BY t.booking_date DESC NULLS LAST
  LIMIT 1
) rep ON true;
ALTER TABLE "bank_connections" DROP COLUMN "custom_name";
ALTER TABLE "bank_accounts" DROP CONSTRAINT "bank_accounts_user_id_fkey";
DELETE FROM "bank_accounts" WHERE "connection_id" IS NULL;
ALTER TABLE "bank_accounts" DROP CONSTRAINT "bank_accounts_connection_fkey";
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_connection_fkey"
  FOREIGN KEY ("connection_id", "user_id") REFERENCES "bank_connections" ("id", "user_id") ON DELETE CASCADE;
ALTER TABLE "bank_accounts" ALTER COLUMN "connection_id" SET NOT NULL;
