-- +goose Up

-- Whether an item should surface on "planning" views (Calendar, Due Soon,
-- and any future one) - not a per-surface flag, one column that any such
-- view consults. 'auto' means "derive it from what the item structurally
-- is": category/merchant/keyword-bound items aggregate live bank spend
-- rather than represent one real scheduled obligation, so their
-- predicted_next is frequently a fabricated placeholder (see
-- item_planning_visibility.go's ShowInPlanning) - not worth cluttering a
-- calendar with. 'always'/'never' are explicit per-item overrides for the
-- rare case the default rule guesses wrong for a given item.
ALTER TABLE "tracked_items" ADD COLUMN "planning_visibility" varchar NOT NULL DEFAULT 'auto';

ALTER TABLE "tracked_items" ADD CONSTRAINT "tracked_items_planning_visibility_chk" CHECK (
  "planning_visibility" IN ('auto', 'always', 'never')
);

-- tracked_items_full's column list is explicit (not ti.*), so - same lesson
-- as 00011/00012/00020/00021 - a new tracked_items column doesn't reach it
-- automatically. Appending at the end of the SELECT list is a valid
-- CREATE OR REPLACE VIEW.
CREATE OR REPLACE VIEW "tracked_items_full" AS
SELECT
  ti.id, ti.user_id, ti.name, ti.type, ti.category, ti.page, ti.price, ti.series_id, ti.created_at,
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

-- +goose Down

DROP VIEW "tracked_items_full";
CREATE VIEW "tracked_items_full" AS
SELECT
  ti.id, ti.user_id, ti.name, ti.type, ti.category, ti.page, ti.price, ti.series_id, ti.created_at,
  cs.interval_days AS cadence_interval_days,
  cs.last_logged AS cadence_last_logged,
  cs.predicted_next AS cadence_predicted_next,
  sp.interval_min_days,
  sp.interval_max_days,
  sp.last_logged AS stock_last_logged,
  sp.predicted_next AS stock_predicted_next,
  ti.binding_kind, ti.binding_category, ti.binding_merchant_id, ti.binding_keyword,
  ti.icon_key, ti.custom_icon_id
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;

ALTER TABLE "tracked_items" DROP CONSTRAINT "tracked_items_planning_visibility_chk";
ALTER TABLE "tracked_items" DROP COLUMN "planning_visibility";
