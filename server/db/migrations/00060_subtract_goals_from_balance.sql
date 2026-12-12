-- +goose Up

-- Whether Expenses headlines the balance after what goals set aside.
ALTER TABLE "users" ADD COLUMN "subtract_goals_from_balance" boolean NOT NULL DEFAULT true;

-- +goose Down

ALTER TABLE "users" DROP COLUMN "subtract_goals_from_balance";
