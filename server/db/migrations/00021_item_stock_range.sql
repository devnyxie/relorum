-- +goose Up

-- Replaces the single averaged avg_interval_days with a min/max day range
-- for consumable/durable items - the "stock depletion gauge" feature.
-- avg_interval_days stays as a maintained midpoint ((min+max)/2) so every
-- existing consumer (monthlyEquivalent, cadenceBuckets, list-view displays)
-- keeps working unchanged. subscription/obligation never populate these -
-- they keep their fixed-cadence model, hence nullable rather than NOT NULL.
ALTER TABLE "tracked_items" ADD COLUMN "interval_min_days" integer;
ALTER TABLE "tracked_items" ADD COLUMN "interval_max_days" integer;
ALTER TABLE "tracked_items" ADD CONSTRAINT "tracked_items_interval_range_chk"
  CHECK (interval_min_days IS NULL OR (interval_min_days > 0 AND interval_max_days >= interval_min_days));

-- Backfill existing consumable/durable rows with a +-15% band around their
-- current avg_interval_days, so they get a gauge immediately instead of
-- degrading to the plain stat-card fallback until their next log/edit.
UPDATE "tracked_items"
SET interval_min_days = GREATEST(1, ROUND(avg_interval_days * 0.85)),
    interval_max_days = GREATEST(1, ROUND(avg_interval_days * 1.15))
WHERE type IN ('consumable', 'durable');

-- +goose Down
ALTER TABLE "tracked_items" DROP CONSTRAINT "tracked_items_interval_range_chk";
ALTER TABLE "tracked_items" DROP COLUMN "interval_max_days";
ALTER TABLE "tracked_items" DROP COLUMN "interval_min_days";
