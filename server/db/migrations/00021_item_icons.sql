-- +goose Up

-- The user's uploaded icon library - a standalone resource independent of
-- any one tracked_items row (many items can reuse one uploaded icon, e.g.
-- one uploaded "cash" icon applied to several items - see icon_key/
-- custom_icon_id below), not a per-item attachment table. Pure relational
-- metadata: the actual PNG bytes live in MinIO (server/objectstore), keyed
-- by this row's id ("<id>.png") - never in this table and never on local
-- disk, since both Docker containers (app, api) are stateless with no
-- shared volume and wouldn't survive a redeploy, and a bytea column here
-- would bloat the primary transactional database for data with no need of
-- transactional guarantees. id is generated in Go (uuid.NewRandom()), same
-- convention as tracked_items/item_events - no DB-side default.
CREATE TABLE "custom_icons" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "width" integer NOT NULL CHECK ("width" > 0),
  "height" integer NOT NULL CHECK ("height" > 0),
  "created_at" timestamp NOT NULL DEFAULT now()
);

-- Backs the "your icons" library listing query (GET /custom-icons).
CREATE INDEX "custom_icons_user_id_idx" ON "custom_icons" ("user_id");

-- Two nullable, mutually-exclusive icon override columns on tracked_items,
-- both NULL by default - today's unchanged behavior (icon fully
-- auto-derived client-side from name/category/type, see
-- lib/icon-map.ts's resolveItemIcon). icon_key selects a built-in catalog
-- icon - an opaque stable string key the frontend catalog defines and
-- looks up (e.g. "brand:netflix", "category:finance"); no DB-side catalog
-- table, since the catalog is static/code-defined with no other consumer.
-- custom_icon_id points at a row in the user's own uploaded library
-- instead.
ALTER TABLE "tracked_items"
  ADD COLUMN "icon_key" varchar CHECK ("icon_key" ~ '^[a-z]+:[a-z0-9_-]+$'),
  ADD COLUMN "custom_icon_id" uuid REFERENCES "custom_icons"("id") ON DELETE SET NULL;

-- At most one override mechanism at a time (or neither, meaning "use the
-- auto-derived icon"). Same NOT (a IS NOT NULL AND b IS NOT NULL) shape as
-- tracked_items_one_link_chk (00012) - two independent nullable pointers,
-- no per-kind payload to validate like the three-way binding_chk.
ALTER TABLE "tracked_items" ADD CONSTRAINT "tracked_items_icon_chk" CHECK (
  NOT ("icon_key" IS NOT NULL AND "custom_icon_id" IS NOT NULL)
);

-- tracked_items_full's column list is explicit (not ti.*), so - same
-- lesson as 00011/00012 - a new tracked_items column doesn't reach it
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
  ti.icon_key, ti.custom_icon_id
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
  ti.binding_kind, ti.binding_category, ti.binding_merchant_id, ti.binding_keyword
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;

ALTER TABLE "tracked_items" DROP CONSTRAINT "tracked_items_icon_chk";
ALTER TABLE "tracked_items"
  DROP COLUMN "icon_key",
  DROP COLUMN "custom_icon_id";

DROP TABLE "custom_icons";
