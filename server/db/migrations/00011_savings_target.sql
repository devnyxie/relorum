-- +goose Up

-- savings_mode: 'none' | 'percent' | 'fixed'. savings_value is interpreted
-- per mode - 0-100 for 'percent' (of avg monthly income), a currency
-- amount for 'fixed'. Default 'none' means zero behavior change for
-- existing users until they opt in via Settings.
ALTER TABLE "users" ADD COLUMN "savings_mode" varchar NOT NULL DEFAULT 'none';
ALTER TABLE "users" ADD COLUMN "savings_value" numeric(12,2);

-- +goose Down
ALTER TABLE "users" DROP COLUMN "savings_mode";
ALTER TABLE "users" DROP COLUMN "savings_value";
