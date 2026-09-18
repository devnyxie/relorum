-- +goose Up

-- Replaces the plain-text "notes" field with "page": a markdown document
-- rendered with GitHub-style formatting (headings, GFM, [!NOTE]-style
-- callouts) on the item's own page - see item-page-editor.tsx /
-- markdown-view.tsx. One freeform field per item rather than two
-- overlapping ones (a short "notes" plus a long "page" duplicated the same
-- concept); existing notes carry over as the page's starting content.
DROP VIEW "tracked_items_full";

ALTER TABLE "tracked_items" ADD COLUMN "page" text;
UPDATE "tracked_items" SET "page" = "notes" WHERE "notes" IS NOT NULL AND "notes" <> '';
ALTER TABLE "tracked_items" DROP COLUMN "notes";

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

-- +goose Down
DROP VIEW "tracked_items_full";

ALTER TABLE "tracked_items" ADD COLUMN "notes" varchar;
UPDATE "tracked_items" SET "notes" = "page" WHERE "page" IS NOT NULL AND "page" <> '';
ALTER TABLE "tracked_items" DROP COLUMN "page";

CREATE VIEW "tracked_items_full" AS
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
