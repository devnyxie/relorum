-- +goose Up

-- Drops "percent" mode (fragile - it depended on income auto-categorization
-- being reliable, which it isn't for every user: income is only ever
-- detected via the single hardcoded WYNAGRODZENIE merchant pattern in
-- 00007_merchant_categorization.sql, so anyone paid another way got a
-- silent zero reserve with no indication why). Existing percent users move
-- to "none" rather than guessing a replacement target for the new mechanic.
UPDATE "users" SET savings_mode = 'none', savings_value = NULL WHERE savings_mode = 'percent';

-- "fixed" is renamed "pillow" - same behavior (a flat, non-growing reserve),
-- clearer name now that it sits alongside "bank"/"goal" (see below).
UPDATE "users" SET savings_mode = 'pillow' WHERE savings_mode = 'fixed';

-- savings_started_at: when the current "bank"/"goal" schedule (re)started -
-- the anchor point monthsElapsed is measured from in
-- server/expenses.go's/server/user.go's shared reserve calc. Not used by
-- "pillow" (a flat amount, nothing to accrue) or "none".
-- savings_target: the ceiling for "goal" mode only - null/unused for
-- "pillow"/"bank" (which grows indefinitely).
-- savings_extra_contributions: one-off manual top-ups ("Add contribution"
-- in Settings), added on top of the scheduled monthly accrual - see
-- server/user.go's contributeSavings. Never decreases except via an
-- explicit reset (server/user.go's resetSavingsGoal).
ALTER TABLE "users" ADD COLUMN "savings_started_at" timestamp;
ALTER TABLE "users" ADD COLUMN "savings_target" numeric(12,2);
ALTER TABLE "users" ADD COLUMN "savings_extra_contributions" numeric(12,2) NOT NULL DEFAULT 0;

-- +goose Down
ALTER TABLE "users" DROP COLUMN "savings_extra_contributions";
ALTER TABLE "users" DROP COLUMN "savings_target";
ALTER TABLE "users" DROP COLUMN "savings_started_at";
