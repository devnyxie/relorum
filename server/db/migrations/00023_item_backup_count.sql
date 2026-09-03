-- +goose Up

-- has_backup (a single yes/no flag) didn't hold up: buying several units in
-- one trip (e.g. 3 toothpastes) is a completely normal real purchase, and a
-- boolean can only ever represent "at least one spare," silently losing the
-- other two. Replaced with a plain count - same two write paths as before
-- (POST /items/:id/backup increments it, recomputeStockStats decrements it
-- by 1 on every real "Used"/"Replaced" press, floored at 0), just counting
-- instead of toggling.
ALTER TABLE "tracked_items" ADD COLUMN "backup_count" integer NOT NULL DEFAULT 0;
UPDATE "tracked_items" SET backup_count = 1 WHERE has_backup;
ALTER TABLE "tracked_items" DROP COLUMN "has_backup";

-- +goose Down
ALTER TABLE "tracked_items" ADD COLUMN "has_backup" boolean NOT NULL DEFAULT false;
UPDATE "tracked_items" SET has_backup = (backup_count > 0);
ALTER TABLE "tracked_items" DROP COLUMN "backup_count";
