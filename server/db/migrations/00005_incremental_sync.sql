-- +goose Up

-- Lets syncBank fetch only what's changed since last time instead of the
-- full recentTransactionsDays window on every call - the previous
-- always-refetch-everything design is what burned through Enable Banking's
-- rate limit after repeated manual syncs. NULL means "never synced", so a
-- first sync still covers the full window.
ALTER TABLE "bank_accounts" ADD COLUMN "last_synced_at" timestamp;

-- +goose Down
ALTER TABLE "bank_accounts" DROP COLUMN "last_synced_at";
