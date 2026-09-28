-- +goose Up

-- Widens goal_contributions.source to let a goal's total progress be
-- corrected directly (AdjustGoalProgress, server/goals/goals.go) instead
-- of only ever growing via a positive manual/scheduled deposit. An
-- 'adjustment' row's amount is the signed difference the correction
-- applied, not a real deposit - kept as its own source value (not lumped
-- into 'manual') so the ledger still tells the two apart.
ALTER TABLE "goal_contributions" DROP CONSTRAINT "goal_contributions_source_check";
ALTER TABLE "goal_contributions" ADD CONSTRAINT "goal_contributions_source_check"
  CHECK ("source" IN ('manual', 'scheduled', 'adjustment'));

-- +goose Down

ALTER TABLE "goal_contributions" DROP CONSTRAINT "goal_contributions_source_check";
ALTER TABLE "goal_contributions" ADD CONSTRAINT "goal_contributions_source_check"
  CHECK ("source" IN ('manual', 'scheduled'));
