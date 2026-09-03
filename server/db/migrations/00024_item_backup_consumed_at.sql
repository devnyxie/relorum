-- +goose Up

-- backup_count (00023) was still a redundant stored aggregate - the count
-- of unconsumed spares is fully derivable from item_events, it just needed
-- a way to record the one real fact that was missing: whether a given
-- 'backup' row has since been promoted to "the unit I'm using now". That's
-- consumed_at, not a counter: nullable, set only on kind='backup' rows,
-- left null until a real "Used"/"Replaced" press consumes it (see
-- recomputeStockStats) or a manual correction does (see setBackupCount).
-- The live count is just COUNT(kind='backup' AND consumed_at IS NULL) -
-- computed in enrichItems from events it already loads, no new query.
-- Deleting or editing a backup row is automatically reflected with no
-- special-casing anywhere, which was the whole point.
ALTER TABLE "item_events" ADD COLUMN "consumed_at" timestamp;
ALTER TABLE "tracked_items" DROP COLUMN "backup_count";

-- +goose Down
ALTER TABLE "tracked_items" ADD COLUMN "backup_count" integer NOT NULL DEFAULT 0;
-- Best-effort backfill only: the dropped column never recorded which
-- specific rows were consumed, so this can't be reconstructed exactly -
-- it just counts every remaining unconsumed 'backup' row per item.
UPDATE "tracked_items" t
SET backup_count = (
  SELECT count(*) FROM item_events e
  WHERE e.item_id = t.id AND e.kind = 'backup' AND e.consumed_at IS NULL
);
ALTER TABLE "item_events" DROP COLUMN "consumed_at";
