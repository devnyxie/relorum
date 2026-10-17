-- +goose Up

-- When the account proved it owns its email: a code from us, or a
-- provider that vouched for it. Every account that exists today counts as
-- verified - verification applies to new password signups only, so no
-- existing user is ever asked to re-verify.
ALTER TABLE "users" ADD COLUMN "email_verified_at" timestamptz;
UPDATE "users" SET "email_verified_at" = "created_at";

-- One-time 6-digit codes we email: verifying a new account's address and
-- resetting a password. Only the hash is stored; a code works once, for a
-- few minutes, and for a few guesses.
CREATE TABLE "email_codes" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "purpose" varchar NOT NULL CHECK ("purpose" IN ('verify_email', 'reset_password')),
  "code_hash" varchar NOT NULL,
  "attempts" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "expires_at" timestamptz NOT NULL,
  "consumed_at" timestamptz
);

CREATE INDEX "email_codes_user_purpose_idx" ON "email_codes" ("user_id", "purpose", "created_at" DESC);

-- One identity per provider per account.
ALTER TABLE "oauth_accounts" ADD CONSTRAINT "oauth_accounts_user_provider_key" UNIQUE ("user_id", "provider");

-- A 'link' flow adds a provider to the signed-in user, so the request has
-- to remember who started it. return_to sends a re-authentication back to
-- the page that asked for it.
ALTER TABLE "oauth_login_requests"
  ADD COLUMN "user_id" uuid REFERENCES "users"("id") ON DELETE CASCADE,
  ADD COLUMN "return_to" varchar;

-- +goose Down
ALTER TABLE "oauth_login_requests" DROP COLUMN "return_to", DROP COLUMN "user_id";
ALTER TABLE "oauth_accounts" DROP CONSTRAINT "oauth_accounts_user_provider_key";
DROP TABLE "email_codes";
ALTER TABLE "users" DROP COLUMN "email_verified_at";
