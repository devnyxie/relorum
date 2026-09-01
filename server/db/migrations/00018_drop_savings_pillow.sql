-- +goose Up

-- Pillow was always a degenerate case of Goal, not a genuinely different
-- mechanic: a goal whose monthly step equals its own target reaches that
-- cap in month 1 (accrual credits the starting month immediately - see
-- computeGoalReserve) and holds there forever, which is exactly pillow's
-- flat, always-reserved behavior. Dropping it as a separate type - a flat
-- reserve is now just a goal where you set the target equal to the
-- monthly amount. Existing pillow rows are converted in place so they
-- keep behaving identically (already fully funded, capped, no further
-- growth): target is pinned to their current value, and they get a
-- default name since every goal now requires one (there's no more
-- "untitled, singular" case to exempt).
UPDATE "savings_goals" SET name = 'Reserve', target = value, started_at = now() WHERE "type" = 'pillow';

ALTER TABLE "savings_goals" ALTER COLUMN "name" SET NOT NULL;
DROP INDEX "savings_goals_one_pillow_per_user_idx";
ALTER TABLE "savings_goals" DROP COLUMN "type";

-- +goose Down
ALTER TABLE "savings_goals" ADD COLUMN "type" varchar NOT NULL DEFAULT 'goal';
ALTER TABLE "savings_goals" ALTER COLUMN "name" DROP NOT NULL;
CREATE UNIQUE INDEX "savings_goals_one_pillow_per_user_idx" ON "savings_goals" ("user_id") WHERE "type" = 'pillow';
