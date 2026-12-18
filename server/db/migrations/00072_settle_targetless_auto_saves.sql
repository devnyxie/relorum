-- +goose Up
-- An automatic auto-save works its amount out from the goal's target and
-- date. Goals that lost either used to keep one switched on that never
-- saved anything; the API now settles it when that happens.
UPDATE "goal_schedules" gs SET "active" = false
FROM "goals" g
WHERE g."id" = gs."goal_id" AND gs."mode" = 'auto' AND (g."target" IS NULL OR g."target_date" IS NULL);

-- +goose Down
SELECT 1;
