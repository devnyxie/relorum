-- +goose Up

-- When a decision was made, as opposed to the day it's dated (decided_on,
-- the purchase's day when there is one). Undo is only offered right after.
ALTER TABLE "wish_outcomes" ADD COLUMN "recorded_at" timestamptz;
UPDATE "wish_outcomes" SET "recorded_at" = "decided_on";
ALTER TABLE "wish_outcomes" ALTER COLUMN "recorded_at" SET NOT NULL, ALTER COLUMN "recorded_at" SET DEFAULT now();

-- +goose Down
ALTER TABLE "wish_outcomes" DROP COLUMN "recorded_at";
