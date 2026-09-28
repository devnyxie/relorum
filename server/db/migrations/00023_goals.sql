-- +goose Up

-- Replaces savings_goals entirely: that table stored a single mutable
-- accrual formula per goal (value * monthsElapsed + extra_contributions)
-- with no record of what happened or when. Goals now work like tracked
-- items (see item_events/00004_tracked_items.sql): an append-only ledger
-- that current progress is always derived from via SUM, never a cached
-- counter.
DROP TABLE "savings_goals";

CREATE TABLE "goals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "name" varchar NOT NULL,
  "icon" varchar,
  -- Both nullable and independent: a target with no date is "save toward
  -- this, no pressure"; a target with a date gets a live-recalculated
  -- suggested monthly pace (see goals.go's suggestedMonthlyPace). A date
  -- with no target isn't meaningful and the API rejects it.
  "target" numeric(12,2),
  "target_date" date,
  "completed_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX "goals_user_id_idx" ON "goals" ("user_id");

-- The ledger. A goal's current progress is always
-- SELECT COALESCE(SUM(amount),0) FROM goal_contributions WHERE goal_id=$1
-- - never stored on the goal row itself.
CREATE TABLE "goal_contributions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "goal_id" uuid NOT NULL REFERENCES "goals"("id") ON DELETE CASCADE,
  "amount" numeric(12,2) NOT NULL,
  "occurred_at" timestamp NOT NULL DEFAULT now(),
  "source" varchar NOT NULL CHECK ("source" IN ('manual', 'scheduled')),
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX "goal_contributions_goal_id_idx" ON "goal_contributions" ("goal_id");

-- At most one recurring auto-save schedule per goal. day_of_month is
-- capped at 28 to sidestep month-length edge cases entirely rather than
-- special-casing short months. last_fired_month (always the 1st of a
-- month) is what materializeDueSchedules checks before inserting a
-- 'scheduled' contribution, so a lazily-run check (there's no job runner
-- in this codebase - see item_cadence_schedules.predicted_next for the
-- same live-computed-prediction convention) can never double-fire.
CREATE TABLE "goal_schedules" (
  "goal_id" uuid PRIMARY KEY REFERENCES "goals"("id") ON DELETE CASCADE,
  "amount" numeric(12,2) NOT NULL,
  "day_of_month" integer NOT NULL CHECK ("day_of_month" BETWEEN 1 AND 28),
  "active" boolean NOT NULL DEFAULT true,
  "last_fired_month" date
);

-- +goose Down

DROP TABLE "goal_schedules";
DROP TABLE "goal_contributions";
DROP TABLE "goals";

CREATE TABLE "savings_goals" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "name" varchar NOT NULL,
  "value" numeric(12,2) NOT NULL,
  "target" numeric(12,2),
  "started_at" timestamp,
  "extra_contributions" numeric(12,2) NOT NULL DEFAULT 0,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX "savings_goals_user_id_idx" ON "savings_goals" ("user_id");
