-- +goose Up

-- Any tracked item can end, not only a subscription: a loan's last payment,
-- a lease running out, coffee given up, shoes that won't be replaced. A row
-- is one stretch the item is out: from ends_on, its last day in effect,
-- until resumes_on (NULL: for good). Its history stays; ending isn't
-- deleting. The item's state (active, ending, paused, ended) is derived from
-- these rows and today, never stored.
--
-- What's still expected before the end follows the kind of end:
--   cancelled_on set (a subscription cancelled with its provider): nothing
--     more is due until it resumes, whatever the dates;
--   otherwise (a last payment, a fixed term, a planned stop): anything due
--     on or before ends_on still is - for a bill paid off, give or take a
--     quarter of its cycle, since payments drift off the contract's dates.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE "item_endings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "item_id" uuid NOT NULL,
  "item_type" varchar NOT NULL,
  "ends_on" date NOT NULL,
  "resumes_on" date CHECK ("resumes_on" IS NULL OR "resumes_on" > "ends_on"),
  "cancelled_on" date CHECK ("cancelled_on" IS NULL OR "item_type" = 'subscription'),
  -- A bill that ran its course (every payment made), not one stopped early.
  "paid_off" boolean NOT NULL DEFAULT false CHECK (NOT "paid_off" OR "item_type" = 'obligation'),
  "notes" varchar CHECK ("notes" IS NULL OR char_length("notes") BETWEEN 1 AND 500),
  "created_at" timestamp NOT NULL DEFAULT now(),
  FOREIGN KEY ("item_id", "item_type") REFERENCES "tracked_items" ("id", "type") ON DELETE CASCADE,
  -- An item is out for one stretch at a time.
  EXCLUDE USING gist ("item_id" WITH =, daterange("ends_on", "resumes_on") WITH &&)
);

CREATE INDEX "item_endings_item_idx" ON "item_endings" ("item_id", "ends_on" DESC);

INSERT INTO "item_endings" ("id", "item_id", "item_type", "ends_on", "resumes_on", "cancelled_on", "notes", "created_at")
SELECT "id", "item_id", 'subscription', "paid_until",
       -- Resubscribing inside the paid period never let it lapse.
       CASE WHEN "resubscribed_on" IS NULL THEN NULL
            WHEN "resubscribed_on" > "paid_until" THEN "resubscribed_on"
            ELSE "paid_until" + 1 END,
       "cancelled_on", "notes", "created_at"
FROM "subscription_cancellations";

-- The last day anything of an ending's item can still fall due.
-- +goose StatementBegin
CREATE FUNCTION "ending_last_due"("item" uuid, "ends_on" date, "paid_off" boolean) RETURNS date
LANGUAGE sql STABLE AS $$
  SELECT ends_on + CASE WHEN paid_off
    THEN COALESCE((SELECT interval_days / 4 FROM item_cadence_schedules WHERE item_id = item), 0)
    ELSE 0 END
$$;
-- +goose StatementEnd

-- The due date the payments (or stock) point to, moved by the item's
-- endings: to the day it resumes when it falls in a stretch it's out,
-- or to none when that stretch has no end.
-- +goose StatementBegin
CREATE FUNCTION "due_after_endings"("item" uuid, "due" date) RETURNS date
LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN e.id IS NULL THEN due ELSE e.resumes_on END
  FROM (SELECT 1) one
  LEFT JOIN LATERAL (
    SELECT id, resumes_on FROM item_endings
    WHERE item_id = item
      AND (cancelled_on IS NOT NULL OR due > ending_last_due(item, ends_on, paid_off))
      AND (resumes_on IS NULL OR due < resumes_on)
    ORDER BY ends_on DESC LIMIT 1
  ) e ON true
$$;
-- +goose StatementEnd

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
  ti.currency
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN LATERAL (
  SELECT MAX(e.occurred_at) AS last_paid FROM item_events e WHERE e.item_id = cs.item_id
) paid ON cs.item_id IS NOT NULL
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;

DROP TABLE "subscription_cancellations";

-- +goose Down

CREATE TABLE "subscription_cancellations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "item_id" uuid NOT NULL,
  "item_type" varchar NOT NULL DEFAULT 'subscription' CHECK ("item_type" = 'subscription'),
  "cancelled_on" date NOT NULL,
  "paid_until" date NOT NULL,
  "notes" varchar CHECK ("notes" IS NULL OR char_length("notes") BETWEEN 1 AND 500),
  "resubscribed_on" date CHECK ("resubscribed_on" IS NULL OR "resubscribed_on" >= "cancelled_on"),
  "created_at" timestamp NOT NULL DEFAULT now(),
  FOREIGN KEY ("item_id", "item_type") REFERENCES "tracked_items" ("id", "type") ON DELETE CASCADE
);
CREATE UNIQUE INDEX "subscription_cancellations_open_idx" ON "subscription_cancellations" ("item_id") WHERE "resubscribed_on" IS NULL;
CREATE INDEX "subscription_cancellations_item_idx" ON "subscription_cancellations" ("item_id", "cancelled_on" DESC);

INSERT INTO "subscription_cancellations" ("id", "item_id", "cancelled_on", "paid_until", "notes", "resubscribed_on", "created_at")
SELECT "id", "item_id", "cancelled_on", "ends_on", "notes", "resumes_on", "created_at"
FROM "item_endings" WHERE "cancelled_on" IS NOT NULL;

DROP VIEW "tracked_items_full";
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

DROP FUNCTION "due_after_endings"(uuid, date);
DROP FUNCTION "ending_last_due"(uuid, date, boolean);
DROP TABLE "item_endings";
