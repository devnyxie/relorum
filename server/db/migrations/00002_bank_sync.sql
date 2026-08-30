-- +goose Up

-- Short-lived record of a connect attempt in flight: Enable Banking's
-- /auth only echoes back the `state` string we gave it, not which ASPSP we
-- asked for, so this is how the callback recovers that context. Deleted
-- once the callback consumes it (see server/bank.go).
CREATE TABLE "bank_auth_requests" (
  "state" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL,
  "aspsp_name" varchar NOT NULL,
  "aspsp_country" varchar NOT NULL,
  "created_at" timestamp NOT NULL
);

-- One row per bank consent the user has granted, via Enable Banking
-- (a licensed PSD2 aggregator - see server/enablebanking.go). Enable
-- Banking's own session_id is the source of truth for whether the consent
-- is still valid; valid_until mirrors what we asked for so we can tell the
-- UI a connection needs refreshing before a call to the bank fails.
CREATE TABLE "bank_connections" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL,
  "aspsp_name" varchar NOT NULL,
  "aspsp_country" varchar NOT NULL,
  "session_id" varchar NOT NULL,
  "status" varchar NOT NULL DEFAULT 'active',
  "valid_until" timestamp,
  "created_at" timestamp NOT NULL
);

CREATE INDEX "bank_connections_user_id_idx" ON "bank_connections" ("user_id");

-- Enable Banking's `uid` is what /accounts/{uid}/transactions expects,
-- distinct from the human-readable account_id (IBAN) - both are kept.
CREATE TABLE "bank_accounts" (
  "id" uuid PRIMARY KEY NOT NULL,
  "connection_id" uuid NOT NULL,
  "account_uid" varchar NOT NULL UNIQUE,
  "iban" varchar,
  "name" varchar,
  "currency" varchar,
  "created_at" timestamp NOT NULL
);

CREATE INDEX "bank_accounts_connection_id_idx" ON "bank_accounts" ("connection_id");

-- external_id is Enable Banking's entry_reference when the bank provides
-- one; when it doesn't (varies by ASPSP) bank.go falls back to a hash of
-- the transaction's other fields so re-syncing stays idempotent either way.
CREATE TABLE "bank_transactions" (
  "id" uuid PRIMARY KEY NOT NULL,
  "account_id" uuid NOT NULL,
  "external_id" varchar NOT NULL,
  "booking_date" date,
  "amount" numeric(12,2) NOT NULL,
  "currency" varchar NOT NULL,
  "credit_debit" varchar NOT NULL,
  "counterparty_name" varchar,
  "description" varchar,
  "created_at" timestamp NOT NULL,
  UNIQUE ("account_id", "external_id")
);

CREATE INDEX "bank_transactions_account_id_idx" ON "bank_transactions" ("account_id");

ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_connection" FOREIGN KEY ("connection_id") REFERENCES "bank_connections" ("id") ON DELETE CASCADE;

ALTER TABLE "bank_transactions" ADD CONSTRAINT "bank_transactions_account" FOREIGN KEY ("account_id") REFERENCES "bank_accounts" ("id") ON DELETE CASCADE;

-- +goose Down
ALTER TABLE "bank_transactions" DROP CONSTRAINT "bank_transactions_account";
ALTER TABLE "bank_accounts" DROP CONSTRAINT "bank_accounts_connection";
DROP TABLE "bank_transactions";
DROP TABLE "bank_accounts";
DROP TABLE "bank_connections";
DROP TABLE "bank_auth_requests";
