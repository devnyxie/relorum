-- +goose Up

-- Replaces the single savings_mode/savings_value/savings_target/
-- savings_started_at/savings_extra_contributions columns on "users" (one
-- config at a time) with a proper one-to-many table - a user can now have
-- one untitled "pillow" (a flat, always-reserved floor) plus any number of
-- named "goal" rows (iPhone, car, ...), each accruing independently on its
-- own schedule. The old "bank" mode (uncapped accrual) folds into "goal"
-- with a null target - an untitled cap-less goal and a titled capped one
-- are the same mechanic, just with/without a name and a ceiling, so it's
-- not a separate type.
CREATE TABLE "savings_goals" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL,
  "type" varchar NOT NULL, -- 'pillow' | 'goal'
  "name" varchar, -- required (app-level) for "goal", null for "pillow" - untitled, singular
  "value" numeric(12,2) NOT NULL, -- pillow: flat reserved amount. goal: monthly accrual step.
  "target" numeric(12,2), -- goal only - null means uncapped (the old "bank" mode)
  "started_at" timestamp, -- goal only - accrual anchor, see computeGoalReserve in server/savings_goals.go
  "extra_contributions" numeric(12,2) NOT NULL DEFAULT 0, -- goal only
  "created_at" timestamp NOT NULL
);

CREATE INDEX "savings_goals_user_id_idx" ON "savings_goals" ("user_id");

-- Only one pillow per user - it's a single untitled floor, not a list.
-- Enforced here (not just app-level) so a race can't create two.
CREATE UNIQUE INDEX "savings_goals_one_pillow_per_user_idx" ON "savings_goals" ("user_id") WHERE "type" = 'pillow';

ALTER TABLE "savings_goals" ADD CONSTRAINT "savings_goals_user" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE;

-- Carry each user's single existing config into the new table before
-- dropping the old columns.
INSERT INTO "savings_goals" (id, user_id, type, name, value, target, started_at, extra_contributions, created_at)
SELECT gen_random_uuid(), id, 'pillow', NULL, savings_value, NULL, NULL, 0, now()
FROM "users" WHERE savings_mode = 'pillow' AND savings_value IS NOT NULL;

INSERT INTO "savings_goals" (id, user_id, type, name, value, target, started_at, extra_contributions, created_at)
SELECT gen_random_uuid(), id, 'goal', 'Savings', savings_value, savings_target, COALESCE(savings_started_at, now()), savings_extra_contributions, now()
FROM "users" WHERE savings_mode IN ('bank', 'goal') AND savings_value IS NOT NULL;

ALTER TABLE "users" DROP COLUMN "savings_mode";
ALTER TABLE "users" DROP COLUMN "savings_value";
ALTER TABLE "users" DROP COLUMN "savings_target";
ALTER TABLE "users" DROP COLUMN "savings_started_at";
ALTER TABLE "users" DROP COLUMN "savings_extra_contributions";

-- +goose Down
-- Lossy by nature (many goals can't collapse back into one column set,
-- same tradeoff as other structural migrations in this codebase, e.g.
-- 00016's drop of merchant_categories) - restores the shape, not the data.
ALTER TABLE "users" ADD COLUMN "savings_mode" varchar NOT NULL DEFAULT 'none';
ALTER TABLE "users" ADD COLUMN "savings_value" numeric(12,2);
ALTER TABLE "users" ADD COLUMN "savings_target" numeric(12,2);
ALTER TABLE "users" ADD COLUMN "savings_started_at" timestamp;
ALTER TABLE "users" ADD COLUMN "savings_extra_contributions" numeric(12,2) NOT NULL DEFAULT 0;
DROP TABLE "savings_goals";
