-- +goose Up

-- An Enable Banking account `uid` lives only as long as its session, so it
-- can't identify an account across a reconnect or consent renewal - doing so
-- duplicated the account (and its transactions) every time. The stable
-- identity is identification_hash ("can be used for matching accounts
-- between multiple sessions"), unique per user. user_id is carried on the
-- account so that uniqueness is enforceable; the composite foreign key keeps
-- it equal to the connection's owner.
ALTER TABLE "bank_connections" ADD CONSTRAINT "bank_connections_id_user_key" UNIQUE ("id", "user_id");

ALTER TABLE "bank_accounts" ADD COLUMN "user_id" uuid;
UPDATE "bank_accounts" ba SET "user_id" = bc."user_id" FROM "bank_connections" bc WHERE bc."id" = ba."connection_id";
ALTER TABLE "bank_accounts" ALTER COLUMN "user_id" SET NOT NULL;

ALTER TABLE "bank_accounts" DROP CONSTRAINT "bank_accounts_connection_id_fkey";
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_connection_fkey"
  FOREIGN KEY ("connection_id", "user_id") REFERENCES "bank_connections" ("id", "user_id") ON DELETE CASCADE;

-- NULL for accounts connected before this was captured (and dev seeds);
-- those keep the old behavior until reconnected once.
ALTER TABLE "bank_accounts" ADD COLUMN "identification_hash" varchar;
UPDATE "bank_accounts" SET "identification_hash" = "info"->>'identification_hash';
CREATE UNIQUE INDEX "bank_accounts_user_identity_idx"
  ON "bank_accounts" ("user_id", "identification_hash") WHERE "identification_hash" IS NOT NULL;

-- +goose Down

DROP INDEX "bank_accounts_user_identity_idx";
ALTER TABLE "bank_accounts" DROP COLUMN "identification_hash";
ALTER TABLE "bank_accounts" DROP CONSTRAINT "bank_accounts_connection_fkey";
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_connection_id_fkey"
  FOREIGN KEY ("connection_id") REFERENCES "bank_connections" ("id") ON DELETE CASCADE;
ALTER TABLE "bank_accounts" DROP COLUMN "user_id";
ALTER TABLE "bank_connections" DROP CONSTRAINT "bank_connections_id_user_key";
