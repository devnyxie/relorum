-- +goose Up

-- Two-bin backup stock: whether a spare has already been bought before the
-- current unit ran out. Deliberately a plain stored flag, not derived from
-- item_events dates - occurred_at is a `date` column (no time-of-day), so a
-- same-day purchase/consumption can't be told apart via date comparison
-- alone. Exactly two write paths touch this: the new /items/:id/backup
-- endpoint sets it true, recomputeStockStats (every real "Used"/"Replaced"
-- press for consumable/durable) clears it back to false.
ALTER TABLE "tracked_items" ADD COLUMN "has_backup" boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE "tracked_items" DROP COLUMN "has_backup";
