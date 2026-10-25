-- +goose Up

-- An account is anywhere the user keeps money: a bank account Relorum syncs,
-- or a manual one (cash, a bank it can't reach) whose balance the user types
-- in. Bank-only columns are set exactly when the account is a bank's.
ALTER TABLE "bank_accounts" RENAME TO "accounts";
ALTER TABLE "accounts" RENAME CONSTRAINT "bank_accounts_pkey" TO "accounts_pkey";
ALTER TABLE "accounts" RENAME CONSTRAINT "bank_accounts_account_uid_key" TO "accounts_account_uid_key";
ALTER TABLE "accounts" RENAME CONSTRAINT "bank_accounts_currency_fkey" TO "accounts_currency_fkey";
ALTER TABLE "accounts" RENAME CONSTRAINT "bank_accounts_connection_fkey" TO "accounts_connection_fkey";
ALTER TABLE "accounts" RENAME CONSTRAINT "bank_accounts_user_id_fkey" TO "accounts_user_id_fkey";
ALTER INDEX "bank_accounts_connection_id_idx" RENAME TO "accounts_connection_id_idx";
ALTER INDEX "bank_accounts_user_identity_idx" RENAME TO "accounts_user_identity_idx";

ALTER TABLE "accounts" ADD COLUMN "kind" varchar NOT NULL DEFAULT 'bank' CHECK ("kind" IN ('bank', 'manual'));
ALTER TABLE "accounts" ALTER COLUMN "kind" DROP DEFAULT;
ALTER TABLE "accounts" ALTER COLUMN "account_uid" DROP NOT NULL;
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_kind_columns_check" CHECK (
  ("kind" = 'bank' AND "account_uid" IS NOT NULL) OR
  ("kind" = 'manual' AND "account_uid" IS NULL AND "connection_id" IS NULL AND "iban" IS NULL
   AND "info" IS NULL AND "identification_hash" IS NULL AND "last_synced_at" IS NULL
   AND "name" IS NOT NULL AND char_length("name") BETWEEN 1 AND 40 AND "name" = btrim("name"))
);
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_id_kind_key" UNIQUE ("id", "kind");

-- Every account has a currency; a bank that omits it is resolved when the
-- account is attached (server/bank/connect.go).
UPDATE "accounts" a SET "currency" = COALESCE(
  (SELECT t."currency" FROM "bank_transactions" t WHERE t."account_id" = a."id" ORDER BY t."booking_date" DESC NULLS LAST LIMIT 1),
  (SELECT u."currency" FROM "users" u WHERE u."id" = a."user_id"))
WHERE a."currency" IS NULL;
ALTER TABLE "accounts" ALTER COLUMN "currency" SET NOT NULL;

-- A manual account's balance as the user stated it, one figure per day; the
-- latest is current, the rest are its history.
CREATE TABLE "account_balance_entries" (
  "account_id" uuid NOT NULL,
  "account_kind" varchar NOT NULL DEFAULT 'manual' CHECK ("account_kind" = 'manual'),
  "recorded_on" date NOT NULL,
  "amount" numeric(12,2) NOT NULL CHECK ("amount" >= 0),
  "created_at" timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY ("account_id", "recorded_on"),
  FOREIGN KEY ("account_id", "account_kind") REFERENCES "accounts" ("id", "kind") ON DELETE CASCADE
);

-- +goose Down

DROP TABLE "account_balance_entries";
DELETE FROM "accounts" WHERE "kind" = 'manual';
ALTER TABLE "accounts" ALTER COLUMN "currency" DROP NOT NULL;
ALTER TABLE "accounts" DROP CONSTRAINT "accounts_id_kind_key";
ALTER TABLE "accounts" DROP CONSTRAINT "accounts_kind_columns_check";
ALTER TABLE "accounts" ALTER COLUMN "account_uid" SET NOT NULL;
ALTER TABLE "accounts" DROP COLUMN "kind";
ALTER INDEX "accounts_user_identity_idx" RENAME TO "bank_accounts_user_identity_idx";
ALTER INDEX "accounts_connection_id_idx" RENAME TO "bank_accounts_connection_id_idx";
ALTER TABLE "accounts" RENAME CONSTRAINT "accounts_user_id_fkey" TO "bank_accounts_user_id_fkey";
ALTER TABLE "accounts" RENAME CONSTRAINT "accounts_connection_fkey" TO "bank_accounts_connection_fkey";
ALTER TABLE "accounts" RENAME CONSTRAINT "accounts_currency_fkey" TO "bank_accounts_currency_fkey";
ALTER TABLE "accounts" RENAME CONSTRAINT "accounts_account_uid_key" TO "bank_accounts_account_uid_key";
ALTER TABLE "accounts" RENAME CONSTRAINT "accounts_pkey" TO "bank_accounts_pkey";
ALTER TABLE "accounts" RENAME TO "bank_accounts";
