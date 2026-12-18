-- +goose Up

-- A transaction is money in or out of an account: one a bank reported, or
-- one the user logged by hand on a manual account. Like accounts, one
-- table with a kind, so everything that reads spending reads both. Bank-only
-- columns are set only on a bank's.
ALTER TABLE "bank_transactions" RENAME TO "transactions";

-- +goose StatementBegin
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conname FROM pg_constraint WHERE conrelid = 'transactions'::regclass AND conname LIKE 'bank_transactions%' LOOP
    EXECUTE format('ALTER TABLE "transactions" RENAME CONSTRAINT %I TO %I', r.conname, substr(r.conname, 6));
  END LOOP;
  FOR r IN SELECT indexname FROM pg_indexes WHERE tablename = 'transactions' AND indexname LIKE 'bank_transactions%'
           AND indexname NOT IN (SELECT conname FROM pg_constraint WHERE conrelid = 'transactions'::regclass) LOOP
    EXECUTE format('ALTER INDEX %I RENAME TO %I', r.indexname, substr(r.indexname, 6));
  END LOOP;
END $$;
-- +goose StatementEnd

ALTER TABLE "transactions" ADD COLUMN "account_kind" varchar NOT NULL DEFAULT 'bank' CHECK ("account_kind" IN ('bank', 'manual'));
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_account_id_fkey";
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_fkey"
  FOREIGN KEY ("account_id", "account_kind") REFERENCES "accounts" ("id", "kind") ON DELETE CASCADE;

ALTER TABLE "transactions" ALTER COLUMN "external_id" DROP NOT NULL;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_kind_columns_check" CHECK (
  ("account_kind" = 'bank' AND "external_id" IS NOT NULL) OR
  ("account_kind" = 'manual' AND "booking_date" IS NOT NULL AND "amount" > 0
   AND "external_id" IS NULL AND "status" IS NULL AND "transaction_id" IS NULL
   AND "balance_after_amount" IS NULL AND "balance_after_currency" IS NULL
   AND "debtor_iban" IS NULL AND "creditor_iban" IS NULL AND "merchant_category_code" IS NULL
   AND "fingerprint" IS NULL AND "series_id" IS NULL AND "day_seq" IS NULL)
);

-- A manual account's balance moves with what's logged after the balance
-- the user last stated (server/balance).
CREATE INDEX "transactions_manual_account_date_idx" ON "transactions" ("account_id", "booking_date")
  WHERE "account_kind" = 'manual';

-- +goose Down

DROP INDEX "transactions_manual_account_date_idx";
DELETE FROM "transactions" WHERE "account_kind" = 'manual';
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_kind_columns_check";
ALTER TABLE "transactions" ALTER COLUMN "external_id" SET NOT NULL;
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_account_fkey";
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_id_fkey"
  FOREIGN KEY ("account_id") REFERENCES "accounts" ("id") ON DELETE CASCADE;
ALTER TABLE "transactions" DROP COLUMN "account_kind";

-- +goose StatementBegin
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conname FROM pg_constraint WHERE conrelid = 'transactions'::regclass AND conname LIKE 'transactions%' LOOP
    EXECUTE format('ALTER TABLE "transactions" RENAME CONSTRAINT %I TO %I', r.conname, 'bank_' || r.conname);
  END LOOP;
  FOR r IN SELECT indexname FROM pg_indexes WHERE tablename = 'transactions' AND indexname LIKE 'transactions%'
           AND indexname NOT IN (SELECT conname FROM pg_constraint WHERE conrelid = 'transactions'::regclass) LOOP
    EXECUTE format('ALTER INDEX %I RENAME TO %I', r.indexname, 'bank_' || r.indexname);
  END LOOP;
END $$;
-- +goose StatementEnd

ALTER TABLE "transactions" RENAME TO "bank_transactions";
