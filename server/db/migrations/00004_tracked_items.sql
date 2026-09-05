-- +goose Up

-- Supertype: every tracked item has exactly one of these rows regardless of
-- type/bank-link status. type/category are the small, closed vocabularies
-- validated below; type drives which of the two 1:1 subtype tables (if any)
-- this item has a row in. price is the one attribute every shape can carry
-- (required for subscription/obligation, optional for consumable/durable -
-- see createItem's per-type validation) - it stays here rather than on
-- either subtype table because it's orthogonal to which shape an item is,
-- same reasoning as series_id below.
CREATE TABLE "tracked_items" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "name" varchar NOT NULL,
  "type" varchar NOT NULL CHECK ("type" IN ('consumable', 'durable', 'subscription', 'obligation')),
  "category" varchar NOT NULL REFERENCES "item_categories"("name"),
  "notes" varchar,
  "price" numeric,
  -- NULL unless this item's cadence/price is derived live from a linked
  -- payment_series instead of being logged manually - see enrichItems in
  -- server/items.go. The UNIQUE constraint below is what actually enforces
  -- "one series per item, one item per series" at the DB level; the old
  -- schema stored this same link redundantly on both tables (see
  -- 00003_payment_series.sql) and relied on application code alone to keep
  -- them in sync.
  "series_id" uuid REFERENCES "payment_series"("id") ON DELETE SET NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  -- A bank-linked item's price is always derived live from its series'
  -- amount_mean (enrichItems), never stored - a stale snapshot here is what
  -- caused three separate bugs before this was a CHECK constraint (see the
  -- old 00032_bank_linked_item_fields_derived.sql).
  CONSTRAINT "tracked_items_price_bank_link_chk" CHECK ("series_id" IS NULL OR "price" IS NULL)
);

CREATE INDEX "tracked_items_user_id_idx" ON "tracked_items" ("user_id");
CREATE UNIQUE INDEX "tracked_items_series_id_idx" ON "tracked_items" ("series_id") WHERE "series_id" IS NOT NULL;

-- Subtype: subscription/obligation shape - one fixed interval, one due
-- date. Never has a row for a bank-linked item (cadence is derived live
-- from the linked series instead - see tracked_items_full below) or for a
-- consumable/durable item (see item_stock_profiles).
CREATE TABLE "item_cadence_schedules" (
  "item_id" uuid PRIMARY KEY REFERENCES "tracked_items"("id") ON DELETE CASCADE,
  "interval_days" integer NOT NULL CHECK ("interval_days" > 0),
  "last_logged" date NOT NULL,
  "predicted_next" date NOT NULL
);

-- Subtype: consumable/durable shape - a learned min/max day range instead
-- of one fixed interval, no fixed due date. Stock quantity itself is never
-- stored here (or anywhere) - it's derived live from item_events, see
-- below.
CREATE TABLE "item_stock_profiles" (
  "item_id" uuid PRIMARY KEY REFERENCES "tracked_items"("id") ON DELETE CASCADE,
  "interval_min_days" integer NOT NULL CHECK ("interval_min_days" > 0),
  "interval_max_days" integer NOT NULL CHECK ("interval_max_days" >= "interval_min_days"),
  "last_logged" date NOT NULL,
  "predicted_next" date NOT NULL
);

-- The shared event ledger every item type logs against.
--   kind='purchase'    - stock-acquiring event (consumable/durable).
--   kind='consumed'    - a real "Used" press (consumable).
--   kind='replacement' - a real cycle event (durable).
--   kind='renewal'     - a real cycle event (subscription).
--   kind='payment'     - a real cycle event (obligation).
--   kind='adjustment'  - a manual stock-count correction, deliberately
--                        excluded from usage-cadence recalibration so a
--                        correction never skews the learned range.
-- Current stock count for consumable/durable items is always
-- count(purchase) - count(the item's own cycle kind) - count(adjustment),
-- floored at 0, computed live from these rows (see enrichItems) - never a
-- stored counter.
CREATE TABLE "item_events" (
  "id" uuid PRIMARY KEY NOT NULL,
  "item_id" uuid NOT NULL REFERENCES "tracked_items"("id") ON DELETE CASCADE,
  "occurred_at" date NOT NULL,
  "kind" varchar NOT NULL
    CHECK ("kind" IN ('purchase', 'consumed', 'replacement', 'renewal', 'payment', 'adjustment')),
  "price" numeric(12,2),
  "notes" varchar,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX "item_events_item_id_idx" ON "item_events" ("item_id", "occurred_at" DESC);

-- Centralizes the "always LEFT JOIN both subtype tables, exactly one side
-- is ever populated" pattern that every full-item read used to duplicate
-- inline (see server/items.go's trackedItemColumns) - a bank-linked row has
-- no row in either child table, so both sides come back NULL and its
-- cadence/dates are derived live from its series instead (see enrichItems).
CREATE VIEW "tracked_items_full" AS
SELECT
  ti.id, ti.user_id, ti.name, ti.type, ti.category, ti.notes, ti.price, ti.series_id, ti.created_at,
  cs.interval_days AS cadence_interval_days,
  cs.last_logged AS cadence_last_logged,
  cs.predicted_next AS cadence_predicted_next,
  sp.interval_min_days,
  sp.interval_max_days,
  sp.last_logged AS stock_last_logged,
  sp.predicted_next AS stock_predicted_next
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;

-- +goose Down
DROP VIEW "tracked_items_full";
DROP TABLE "item_events";
DROP TABLE "item_stock_profiles";
DROP TABLE "item_cadence_schedules";
DROP TABLE "tracked_items";
