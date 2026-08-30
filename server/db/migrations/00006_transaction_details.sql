-- +goose Up

ALTER TABLE "bank_transactions" ADD COLUMN "status" varchar;
ALTER TABLE "bank_transactions" ADD COLUMN "transaction_id" varchar;
ALTER TABLE "bank_transactions" ADD COLUMN "balance_after_amount" numeric(12,2);
ALTER TABLE "bank_transactions" ADD COLUMN "balance_after_currency" varchar;
ALTER TABLE "bank_transactions" ADD COLUMN "debtor_iban" varchar;
ALTER TABLE "bank_transactions" ADD COLUMN "creditor_iban" varchar;

-- Forces the next /bank/sync to be a full re-fetch (instead of the
-- incremental few-day window from 00005_incremental_sync.sql) so it can
-- backfill the columns above onto rows that already exist, via the
-- ON CONFLICT DO UPDATE change in server/bank.go. Do not trigger that sync
-- until any Enable Banking rate limit has cleared - it's the same cost as
-- the original first sync.
UPDATE "bank_accounts" SET "last_synced_at" = NULL;

-- +goose Down
ALTER TABLE "bank_transactions" DROP COLUMN "status";
ALTER TABLE "bank_transactions" DROP COLUMN "transaction_id";
ALTER TABLE "bank_transactions" DROP COLUMN "balance_after_amount";
ALTER TABLE "bank_transactions" DROP COLUMN "balance_after_currency";
ALTER TABLE "bank_transactions" DROP COLUMN "debtor_iban";
ALTER TABLE "bank_transactions" DROP COLUMN "creditor_iban";
