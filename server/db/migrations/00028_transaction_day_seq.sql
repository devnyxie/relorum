-- +goose Up

-- True position of a transaction among its account's transactions on the
-- same booking_date (1 = first of the day), derived from the balance chain
-- by server/balance/sequence.go. created_at can't stand in for this: Enable
-- Banking returns pages newest-first, so insertion time runs backwards
-- within one sync and forwards across syncs, and id is a random UUID. Every
-- "end-of-day balance" and running-balance ordering reads this instead.
-- NULL = not sequenced yet (backfilled at server start).
ALTER TABLE "bank_transactions" ADD COLUMN "day_seq" integer;

CREATE INDEX "bank_transactions_account_ledger_idx"
  ON "bank_transactions" ("account_id", "booking_date", "day_seq");

-- +goose Down
DROP INDEX "bank_transactions_account_ledger_idx";
ALTER TABLE "bank_transactions" DROP COLUMN "day_seq";
