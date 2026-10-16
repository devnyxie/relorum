-- +goose Up

-- When the owner last opened this item (drawer or page) - drives the
-- sidebar's "recently viewed" list. On the item itself, not a join table:
-- items have exactly one owner, so "who viewed it" is already user_id.
ALTER TABLE "tracked_items" ADD COLUMN "last_viewed_at" timestamp;

CREATE INDEX "tracked_items_recently_viewed_idx"
  ON "tracked_items" ("user_id", "last_viewed_at" DESC)
  WHERE "last_viewed_at" IS NOT NULL;

-- tracked_items_full's column list is explicit; append the new column.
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
  ti.last_viewed_at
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
  ti.planning_visibility
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;

DROP INDEX "tracked_items_recently_viewed_idx";
ALTER TABLE "tracked_items" DROP COLUMN "last_viewed_at";
