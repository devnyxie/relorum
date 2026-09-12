-- +goose Up

-- Generalizes how a tracked item can be linked to real bank data. Today
-- series_id is the only mechanism - exactly one specific recurring
-- payment. These four columns add three more binding kinds - a whole
-- category, a whole merchant (e.g. "Zabka", which fragments into several
-- payment_series rows by amount band - see merchants.merchant_id), or a
-- free-text keyword - each resolving to a SET of matching bank_transactions
-- rather than one series. Flat nullable columns, not per-kind subtype
-- tables: the three kinds differ only in which column holds the match key
-- and which predicate joins to bank_transactions, not in behavior (see
-- server/aggregate, the shared module that resolves any of them to stats) -
-- unlike item_cadence_schedules/item_stock_profiles, which earn their own
-- tables because cadence and stock genuinely compute differently.
ALTER TABLE "tracked_items"
  ADD COLUMN "binding_kind" varchar CHECK ("binding_kind" IN ('category','merchant','keyword')),
  ADD COLUMN "binding_category" varchar REFERENCES "expense_categories"("name"),
  ADD COLUMN "binding_merchant_id" uuid REFERENCES "merchants"("id") ON DELETE SET NULL,
  ADD COLUMN "binding_keyword" varchar;

ALTER TABLE "tracked_items" ADD CONSTRAINT "tracked_items_binding_chk" CHECK (
  ("binding_kind" IS NULL AND "binding_category" IS NULL AND "binding_merchant_id" IS NULL AND "binding_keyword" IS NULL)
  OR ("binding_kind" = 'category' AND "binding_category" IS NOT NULL AND "binding_merchant_id" IS NULL AND "binding_keyword" IS NULL)
  OR ("binding_kind" = 'merchant' AND "binding_merchant_id" IS NOT NULL AND "binding_category" IS NULL AND "binding_keyword" IS NULL)
  OR ("binding_kind" = 'keyword' AND "binding_keyword" IS NOT NULL AND "binding_category" IS NULL AND "binding_merchant_id" IS NULL)
);

-- An item has at most one linking mechanism: series_id XOR a binding, or
-- neither (a manual item). No reverse uniqueness on the binding columns
-- (unlike tracked_items_series_id_idx for series_id) - a category/merchant/
-- keyword may legitimately back more than one item, confirmed intentional.
ALTER TABLE "tracked_items" ADD CONSTRAINT "tracked_items_one_link_chk" CHECK (
  NOT ("series_id" IS NOT NULL AND "binding_kind" IS NOT NULL)
);

-- Extends the existing bank-link price guard to cover bindings the same
-- way: a linked item's price is always derived live, never stored.
ALTER TABLE "tracked_items" DROP CONSTRAINT "tracked_items_price_bank_link_chk";
ALTER TABLE "tracked_items" ADD CONSTRAINT "tracked_items_price_bank_link_chk" CHECK (
  "price" IS NULL OR ("series_id" IS NULL AND "binding_kind" IS NULL)
);

-- tracked_items_full's column list is explicit (not ti.*), so - same
-- lesson as payment_series_resolved (00011) - a new tracked_items column
-- doesn't reach it automatically. Appending at the end of the SELECT list
-- is a valid CREATE OR REPLACE VIEW (only dropping/reordering existing
-- output columns is disallowed), so this one doesn't need a drop+recreate.
CREATE OR REPLACE VIEW "tracked_items_full" AS
SELECT
  ti.id, ti.user_id, ti.name, ti.type, ti.category, ti.notes, ti.price, ti.series_id, ti.created_at,
  cs.interval_days AS cadence_interval_days,
  cs.last_logged AS cadence_last_logged,
  cs.predicted_next AS cadence_predicted_next,
  sp.interval_min_days,
  sp.interval_max_days,
  sp.last_logged AS stock_last_logged,
  sp.predicted_next AS stock_predicted_next,
  ti.binding_kind, ti.binding_category, ti.binding_merchant_id, ti.binding_keyword
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;

-- +goose Down

-- Restore the pre-binding view first (removing its dependency on the
-- binding columns) so the ALTER TABLE below can drop them. DROP+CREATE,
-- not CREATE OR REPLACE - Postgres allows appending trailing columns via
-- REPLACE (that's how Up does it) but refuses to drop them that way.
DROP VIEW "tracked_items_full";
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

ALTER TABLE "tracked_items" DROP CONSTRAINT "tracked_items_price_bank_link_chk";
ALTER TABLE "tracked_items" ADD CONSTRAINT "tracked_items_price_bank_link_chk" CHECK ("series_id" IS NULL OR "price" IS NULL);

ALTER TABLE "tracked_items" DROP CONSTRAINT "tracked_items_one_link_chk";
ALTER TABLE "tracked_items" DROP CONSTRAINT "tracked_items_binding_chk";
ALTER TABLE "tracked_items"
  DROP COLUMN "binding_kind",
  DROP COLUMN "binding_category",
  DROP COLUMN "binding_merchant_id",
  DROP COLUMN "binding_keyword";
