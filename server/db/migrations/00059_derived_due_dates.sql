-- +goose Up

-- Due dates are derived, never stored. A stored copy was rolled forward
-- past today on every edit, erasing overdue. A cadence schedule keeps only
-- what the user stated: its interval and the first due date (anchor_date,
-- used while nothing is paid). Next due is the latest payment plus the
-- interval, never before a resubscribe (a bank-fed one waits for the charge
-- instead of logging a payment). Stock is due interval_max_days after its
-- last cycle.
ALTER TABLE "item_cadence_schedules" ADD COLUMN "anchor_date" date;
UPDATE "item_cadence_schedules" cs SET "anchor_date" = COALESCE(
  (SELECT MIN(e."occurred_at") FROM "item_events" e WHERE e."item_id" = cs."item_id"),
  cs."last_logged" + cs."interval_days"
);
ALTER TABLE "item_cadence_schedules" ALTER COLUMN "anchor_date" SET NOT NULL;

DROP VIEW "tracked_items_full";
ALTER TABLE "item_cadence_schedules" DROP COLUMN "last_logged", DROP COLUMN "predicted_next";
ALTER TABLE "item_stock_profiles" DROP COLUMN "predicted_next";

CREATE VIEW "tracked_items_full" AS
SELECT
  ti.id, ti.user_id, ti.name, ti.type, ti.page, ti.price, ti.created_at,
  cs.interval_days AS cadence_interval_days,
  paid.last_paid AS cadence_last_logged,
  GREATEST(COALESCE(paid.last_paid + cs.interval_days, cs.anchor_date), paid.resubscribed_on) AS cadence_next_due,
  sp.interval_min_days,
  sp.interval_max_days,
  sp.last_logged AS stock_last_logged,
  sp.last_logged + sp.interval_max_days AS stock_next_due,
  ti.icon_key, ti.custom_icon_id,
  ti.planning_visibility,
  ti.last_viewed_at,
  ti.pinned_at,
  ti.currency
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN LATERAL (
  SELECT
    (SELECT MAX(e.occurred_at) FROM item_events e WHERE e.item_id = cs.item_id) AS last_paid,
    (SELECT MAX(c.resubscribed_on) FROM subscription_cancellations c WHERE c.item_id = cs.item_id) AS resubscribed_on
) paid ON cs.item_id IS NOT NULL
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;

-- +goose Down

ALTER TABLE "item_cadence_schedules" ADD COLUMN "last_logged" date, ADD COLUMN "predicted_next" date;
UPDATE "item_cadence_schedules" cs SET
  "last_logged" = COALESCE(full_row.cadence_last_logged, cs."anchor_date" - cs."interval_days"),
  "predicted_next" = full_row.cadence_next_due
FROM "tracked_items_full" full_row WHERE full_row.id = cs."item_id";
ALTER TABLE "item_cadence_schedules" ALTER COLUMN "last_logged" SET NOT NULL, ALTER COLUMN "predicted_next" SET NOT NULL;

ALTER TABLE "item_stock_profiles" ADD COLUMN "predicted_next" date;
UPDATE "item_stock_profiles" SET "predicted_next" = "last_logged" + "interval_max_days";
ALTER TABLE "item_stock_profiles" ALTER COLUMN "predicted_next" SET NOT NULL;

DROP VIEW "tracked_items_full";
ALTER TABLE "item_cadence_schedules" DROP COLUMN "anchor_date";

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
  ti.pinned_at,
  ti.currency
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;
