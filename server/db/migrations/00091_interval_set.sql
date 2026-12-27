-- +goose Up

-- How often an item repeats is measured from its charges until the user
-- says: a chosen interval is theirs, and new charges leave it alone.
ALTER TABLE "item_cadence_schedules" ADD COLUMN "interval_set" boolean NOT NULL DEFAULT false;

DROP VIEW "tracked_items_full";
CREATE VIEW "tracked_items_full" AS
SELECT
  ti.id, ti.user_id, ti.name, ti.type, ti.page, ti.price, ti.created_at,
  cs.interval_days AS cadence_interval_days,
  paid.last_paid AS cadence_last_logged,
  due_after_endings(ti.id, COALESCE(paid.last_paid + cs.interval_days, cs.anchor_date)) AS cadence_next_due,
  sp.interval_min_days,
  sp.interval_max_days,
  sp.last_logged AS stock_last_logged,
  due_after_endings(ti.id, sp.last_logged + sp.interval_max_days) AS stock_next_due,
  ti.icon_key, ti.custom_icon_id,
  ti.planning_visibility,
  ti.last_viewed_at,
  ti.pinned_at,
  ti.currency,
  cs.interval_set AS cadence_interval_set
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN LATERAL (
  SELECT MAX(e.occurred_at) AS last_paid FROM item_events e WHERE e.item_id = cs.item_id
) paid ON cs.item_id IS NOT NULL
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;

-- +goose Down

DROP VIEW "tracked_items_full";
ALTER TABLE "item_cadence_schedules" DROP COLUMN "interval_set";
CREATE VIEW "tracked_items_full" AS
SELECT
  ti.id, ti.user_id, ti.name, ti.type, ti.page, ti.price, ti.created_at,
  cs.interval_days AS cadence_interval_days,
  paid.last_paid AS cadence_last_logged,
  due_after_endings(ti.id, COALESCE(paid.last_paid + cs.interval_days, cs.anchor_date)) AS cadence_next_due,
  sp.interval_min_days,
  sp.interval_max_days,
  sp.last_logged AS stock_last_logged,
  due_after_endings(ti.id, sp.last_logged + sp.interval_max_days) AS stock_next_due,
  ti.icon_key, ti.custom_icon_id,
  ti.planning_visibility,
  ti.last_viewed_at,
  ti.pinned_at,
  ti.currency
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN LATERAL (
  SELECT MAX(e.occurred_at) AS last_paid FROM item_events e WHERE e.item_id = cs.item_id
) paid ON cs.item_id IS NOT NULL
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;
