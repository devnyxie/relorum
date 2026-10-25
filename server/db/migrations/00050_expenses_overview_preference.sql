-- +goose Up

-- Whether Expenses opens on the Overview (every bank, converted) when there
-- are two or more banks, or goes straight to the first bank's tab.
ALTER TABLE "users" ADD COLUMN "show_expenses_overview" boolean NOT NULL DEFAULT true;

-- +goose Down

ALTER TABLE "users" DROP COLUMN "show_expenses_overview";
