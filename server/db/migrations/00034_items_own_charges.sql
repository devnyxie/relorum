-- +goose Up

-- Items own bank charges. A charge is an entry in the item's history (an
-- item_events row that points at its transaction), so a bank-fed item works
-- like any other: it keeps its own schedule and its charges move it along.
-- Charges arrive by a rule (a bill, or every charge from one shop) or by
-- hand. A transaction belongs to at most one item, so no monthly total ever
-- counts it twice. Replaces tracked_items.series_id and the binding_*
-- columns; category and keyword bindings are dropped (Expenses already
-- totals spend by category).

ALTER TABLE "item_events"
  ADD COLUMN "transaction_id" uuid REFERENCES "bank_transactions"("id") ON DELETE SET NULL;
CREATE UNIQUE INDEX "item_events_transaction_id_idx" ON "item_events" ("transaction_id") WHERE "transaction_id" IS NOT NULL;

CREATE TABLE "item_rules" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "item_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "kind" varchar NOT NULL CHECK ("kind" IN ('series', 'merchant')),
  "series_id" uuid REFERENCES "payment_series"("id") ON DELETE CASCADE,
  "merchant_id" uuid REFERENCES "merchants"("id") ON DELETE CASCADE,
  "created_at" timestamp NOT NULL DEFAULT now(),
  FOREIGN KEY ("item_id", "user_id") REFERENCES "tracked_items"("id", "user_id") ON DELETE CASCADE,
  CHECK (("kind" = 'series' AND "series_id" IS NOT NULL AND "merchant_id" IS NULL)
      OR ("kind" = 'merchant' AND "merchant_id" IS NOT NULL AND "series_id" IS NULL))
);
-- One item per bill, one item per shop.
CREATE UNIQUE INDEX "item_rules_series_idx" ON "item_rules" ("series_id") WHERE "series_id" IS NOT NULL;
CREATE UNIQUE INDEX "item_rules_merchant_idx" ON "item_rules" ("user_id", "merchant_id") WHERE "merchant_id" IS NOT NULL;
CREATE INDEX "item_rules_item_idx" ON "item_rules" ("item_id");

-- A charge the user took off an item, so its rule never puts it back.
CREATE TABLE "item_charge_exclusions" (
  "item_id" uuid NOT NULL REFERENCES "tracked_items"("id") ON DELETE CASCADE,
  "transaction_id" uuid NOT NULL REFERENCES "bank_transactions"("id") ON DELETE CASCADE,
  PRIMARY KEY ("item_id", "transaction_id")
);

-- Bill-linked items: their series becomes a rule, its charges become history.
INSERT INTO "item_rules" ("item_id", "user_id", "kind", "series_id")
SELECT ti.id, ti.user_id, 'series', ti.series_id FROM "tracked_items" ti WHERE ti.series_id IS NOT NULL;

INSERT INTO "item_rules" ("item_id", "user_id", "kind", "merchant_id")
SELECT ti.id, ti.user_id, 'merchant', ti.binding_merchant_id
FROM "tracked_items" ti WHERE ti.binding_kind = 'merchant' AND ti.binding_merchant_id IS NOT NULL;

INSERT INTO "item_events" ("id", "item_id", "occurred_at", "kind", "price", "transaction_id")
SELECT gen_random_uuid(), ti.id, t.booking_date,
       CASE ti.type WHEN 'consumable' THEN 'purchase' WHEN 'durable' THEN 'replacement' WHEN 'subscription' THEN 'renewal' ELSE 'payment' END,
       abs(t.amount), t.id
FROM "tracked_items" ti
JOIN "item_rules" r ON r.item_id = ti.id
JOIN "payment_series" ps ON (r.kind = 'series' AND ps.id = r.series_id) OR (r.kind = 'merchant' AND ps.merchant_id = r.merchant_id AND ps.user_id = ti.user_id)
JOIN "bank_transactions" t ON t.series_id = ps.id
WHERE t.booking_date IS NOT NULL AND t.credit_debit = 'DBIT'
ON CONFLICT DO NOTHING;

-- Every item now keeps its own schedule. Bank-fed items get one from their
-- charges: the series' rhythm (or the average gap), anchored on the latest
-- charge; category- and keyword-bound items start a plain 30-day schedule.
CREATE TEMP TABLE "linked_schedule" ON COMMIT DROP AS
SELECT ti.id AS item_id, ti.type,
       GREATEST(1, round(COALESCE(
         (SELECT ps.avg_interval_days FROM "item_rules" r JOIN "payment_series" ps ON ps.id = r.series_id WHERE r.item_id = ti.id LIMIT 1),
         (SELECT (max(e.occurred_at) - min(e.occurred_at))::numeric / NULLIF(count(*) - 1, 0) FROM "item_events" e WHERE e.item_id = ti.id AND e.transaction_id IS NOT NULL),
         30)))::int AS interval_days,
       COALESCE(
         (SELECT max(e.occurred_at) FROM "item_events" e WHERE e.item_id = ti.id),
         ti.created_at::date) AS last_logged,
       (SELECT e.price FROM "item_events" e WHERE e.item_id = ti.id AND e.transaction_id IS NOT NULL ORDER BY e.occurred_at DESC LIMIT 1) AS latest_price
FROM "tracked_items" ti
WHERE ti.series_id IS NOT NULL OR ti.binding_kind IS NOT NULL;

INSERT INTO "item_cadence_schedules" ("item_id", "interval_days", "last_logged", "predicted_next")
SELECT s.item_id, s.interval_days, s.last_logged,
       s.last_logged + s.interval_days * GREATEST(1, ceil((current_date - s.last_logged)::numeric / s.interval_days))::int
FROM linked_schedule s WHERE s.type IN ('subscription', 'obligation')
ON CONFLICT ("item_id") DO NOTHING;

INSERT INTO "item_stock_profiles" ("item_id", "interval_min_days", "interval_max_days", "last_logged", "predicted_next")
SELECT s.item_id, GREATEST(1, round(s.interval_days * 0.85))::int, GREATEST(1, round(s.interval_days * 1.15))::int,
       s.last_logged, s.last_logged + GREATEST(1, round(s.interval_days * 1.15))::int
FROM linked_schedule s WHERE s.type IN ('consumable', 'durable')
ON CONFLICT ("item_id") DO NOTHING;

ALTER TABLE "tracked_items" DROP CONSTRAINT "tracked_items_price_bank_link_chk";

-- Category items keep the monthly figure they showed: an average month of
-- their category's spend over the last 90 days, as a 30-day price.
UPDATE "tracked_items" ti SET "price" = COALESCE(s.latest_price, (
  SELECT round(sum(t.amount) / 3, 2)
  FROM "bank_transactions" t
  JOIN "bank_accounts" ba ON ba.id = t.account_id
  JOIN "bank_connections" bc ON bc.id = ba.connection_id
  WHERE bc.user_id = ti.user_id AND t.credit_debit = 'DBIT' AND t.category = ti.binding_category
    AND t.booking_date >= current_date - 90
), ti.price)
FROM linked_schedule s
WHERE s.item_id = ti.id;

ALTER TABLE "tracked_items" DROP CONSTRAINT "tracked_items_one_link_chk";
ALTER TABLE "tracked_items" DROP CONSTRAINT "tracked_items_binding_chk";
DROP VIEW "tracked_items_full";
ALTER TABLE "tracked_items"
  DROP COLUMN "series_id",
  DROP COLUMN "binding_kind",
  DROP COLUMN "binding_category",
  DROP COLUMN "binding_merchant_id",
  DROP COLUMN "binding_keyword";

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
  ti.planning_visibility
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;

-- +goose Down

DROP VIEW "tracked_items_full";
ALTER TABLE "tracked_items"
  ADD COLUMN "series_id" uuid REFERENCES "payment_series"("id") ON DELETE SET NULL,
  ADD COLUMN "binding_kind" varchar CHECK ("binding_kind" IN ('category', 'merchant', 'keyword')),
  ADD COLUMN "binding_category" varchar REFERENCES "expense_categories"("name"),
  ADD COLUMN "binding_merchant_id" uuid REFERENCES "merchants"("id") ON DELETE SET NULL,
  ADD COLUMN "binding_keyword" varchar;
CREATE UNIQUE INDEX "tracked_items_series_id_idx" ON "tracked_items" ("series_id") WHERE "series_id" IS NOT NULL;

-- Rules back to links; a bank-linked item stores no price and no schedule.
-- Hand-picked charges and dropped category bindings have no old equivalent.
UPDATE "tracked_items" ti SET "series_id" = r.series_id, "price" = NULL
FROM "item_rules" r WHERE r.item_id = ti.id AND r.kind = 'series';
UPDATE "tracked_items" ti SET "binding_kind" = 'merchant', "binding_merchant_id" = r.merchant_id, "price" = NULL
FROM "item_rules" r WHERE r.item_id = ti.id AND r.kind = 'merchant' AND ti.series_id IS NULL;
DELETE FROM "item_cadence_schedules" WHERE "item_id" IN (SELECT "id" FROM "tracked_items" WHERE "series_id" IS NOT NULL OR "binding_kind" IS NOT NULL);
DELETE FROM "item_stock_profiles" WHERE "item_id" IN (SELECT "id" FROM "tracked_items" WHERE "series_id" IS NOT NULL OR "binding_kind" IS NOT NULL);
DELETE FROM "item_events" WHERE "transaction_id" IS NOT NULL;

ALTER TABLE "tracked_items" ADD CONSTRAINT "tracked_items_binding_chk" CHECK (
  ("binding_kind" IS NULL AND "binding_category" IS NULL AND "binding_merchant_id" IS NULL AND "binding_keyword" IS NULL)
  OR ("binding_kind" = 'category' AND "binding_category" IS NOT NULL AND "binding_merchant_id" IS NULL AND "binding_keyword" IS NULL)
  OR ("binding_kind" = 'merchant' AND "binding_merchant_id" IS NOT NULL AND "binding_category" IS NULL AND "binding_keyword" IS NULL)
  OR ("binding_kind" = 'keyword' AND "binding_keyword" IS NOT NULL AND "binding_category" IS NULL AND "binding_merchant_id" IS NULL));
ALTER TABLE "tracked_items" ADD CONSTRAINT "tracked_items_one_link_chk" CHECK (NOT ("series_id" IS NOT NULL AND "binding_kind" IS NOT NULL));
ALTER TABLE "tracked_items" ADD CONSTRAINT "tracked_items_price_bank_link_chk" CHECK ("price" IS NULL OR ("series_id" IS NULL AND "binding_kind" IS NULL));

CREATE VIEW "tracked_items_full" AS
SELECT
  ti.id, ti.user_id, ti.name, ti.type, ti.page, ti.price, ti.series_id, ti.created_at,
  cs.interval_days AS cadence_interval_days,
  cs.last_logged AS cadence_last_logged,
  cs.predicted_next AS cadence_predicted_next,
  sp.interval_min_days,
  sp.interval_max_days,
  sp.last_logged AS stock_last_logged,
  sp.predicted_next AS stock_predicted_next,
  ti.binding_kind, ti.binding_category, ti.binding_merchant_id, ti.binding_keyword,
  ti.icon_key, ti.custom_icon_id,
  ti.planning_visibility
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;

DROP TABLE "item_charge_exclusions";
DROP TABLE "item_rules";
DROP INDEX "item_events_transaction_id_idx";
ALTER TABLE "item_events" DROP COLUMN "transaction_id";
