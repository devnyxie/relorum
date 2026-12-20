-- +goose Up
-- A rule's amounts are learned from charges (with a little slack around
-- them) until the user sets them: then they're exactly what was asked for,
-- "every payment of exactly 30 zł".
ALTER TABLE "item_rules" ADD COLUMN "learned" boolean NOT NULL DEFAULT true;

-- +goose Down
ALTER TABLE "item_rules" DROP COLUMN "learned";
