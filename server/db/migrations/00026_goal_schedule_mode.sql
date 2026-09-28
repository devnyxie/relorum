-- +goose Up

-- A schedule's amount can now be "fixed" (a stored number the user
-- commits to) or "auto" (never stored - resolveScheduleAmount derives it
-- live from the same suggestedMonthlyPace formula every time, so it
-- keeps adjusting as the target date approaches or deposits land). "Off"
-- stays the row's absence, same as before this migration - mode only
-- distinguishes the two states a row can actually be in.
ALTER TABLE "goal_schedules" ALTER COLUMN "amount" DROP NOT NULL;
ALTER TABLE "goal_schedules" ADD COLUMN "mode" varchar NOT NULL DEFAULT 'fixed';

ALTER TABLE "goal_schedules" ADD CONSTRAINT "goal_schedules_mode_chk" CHECK ("mode" IN ('fixed', 'auto'));
ALTER TABLE "goal_schedules" ADD CONSTRAINT "goal_schedules_amount_mode_chk" CHECK (
  ("mode" = 'fixed' AND "amount" IS NOT NULL AND "amount" > 0) OR
  ("mode" = 'auto' AND "amount" IS NULL)
);

-- +goose Down

ALTER TABLE "goal_schedules" DROP CONSTRAINT "goal_schedules_amount_mode_chk";
ALTER TABLE "goal_schedules" DROP CONSTRAINT "goal_schedules_mode_chk";
ALTER TABLE "goal_schedules" DROP COLUMN "mode";
UPDATE "goal_schedules" SET "amount" = 0 WHERE "amount" IS NULL;
ALTER TABLE "goal_schedules" ALTER COLUMN "amount" SET NOT NULL;
