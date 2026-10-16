-- +goose Up

-- Set while the item is pinned to the sidebar; pins list in the order made.
ALTER TABLE "tracked_items" ADD COLUMN "pinned_at" timestamp;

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
  ti.pinned_at
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;

-- +goose Down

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
  ti.last_viewed_at
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;

ALTER TABLE "tracked_items" DROP COLUMN "pinned_at";
