-- +goose Up

-- The amount the Flexible widget keeps back from the user's lowest balance
-- as a safety margin. NULL = automatic (a share of a typical month's
-- spending, see server/expenses/flexible.go).
ALTER TABLE "users" ADD COLUMN "flexible_cushion" numeric(12,2)
  CHECK ("flexible_cushion" IS NULL OR "flexible_cushion" >= 0);

-- +goose Down
ALTER TABLE "users" DROP COLUMN "flexible_cushion";
