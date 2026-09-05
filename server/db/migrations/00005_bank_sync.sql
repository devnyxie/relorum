-- +goose Up

-- Short-lived record of a connect attempt in flight: Enable Banking's
-- /auth only echoes back the `state` string we gave it, not which ASPSP we
-- asked for, so this is how the callback recovers that context. Deleted
-- once the callback consumes it (see server/bank.go).
CREATE TABLE "bank_auth_requests" (
  "state" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "aspsp_name" varchar NOT NULL,
  "aspsp_country" varchar NOT NULL,
  "created_at" timestamp NOT NULL
);

-- One row per bank consent the user has granted, via Enable Banking (a
-- licensed PSD2 aggregator - see server/enablebanking.go). Enable Banking's
-- own session_id is the source of truth for whether the consent is still
-- valid; valid_until mirrors what we asked for so we can tell the UI a
-- connection needs refreshing before a call to the bank fails. status has
-- only ever had one real value in this app's lifetime so far - the CHECK
-- documents that rather than leaving it a silently-unconstrained string.
CREATE TABLE "bank_connections" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "aspsp_name" varchar NOT NULL,
  "aspsp_country" varchar NOT NULL,
  "session_id" varchar NOT NULL,
  "status" varchar NOT NULL DEFAULT 'active' CHECK ("status" IN ('active')),
  "valid_until" timestamp,
  "created_at" timestamp NOT NULL
);

CREATE INDEX "bank_connections_user_id_idx" ON "bank_connections" ("user_id");

-- Enable Banking's `uid` is what /accounts/{uid}/transactions expects,
-- distinct from the human-readable account_id (IBAN) - both are kept. info
-- is the account's raw one-time Enable Banking payload (product name,
-- postal address, ...) - captured because there's no endpoint to re-fetch
-- it later (confirmed against the real API), so it has to be stored
-- verbatim now or never rather than normalized into columns.
CREATE TABLE "bank_accounts" (
  "id" uuid PRIMARY KEY NOT NULL,
  "connection_id" uuid NOT NULL REFERENCES "bank_connections"("id") ON DELETE CASCADE,
  "account_uid" varchar NOT NULL UNIQUE,
  "iban" varchar,
  "name" varchar,
  "currency" varchar,
  "last_synced_at" timestamp,
  "info" jsonb,
  "created_at" timestamp NOT NULL
);

CREATE INDEX "bank_accounts_connection_id_idx" ON "bank_accounts" ("connection_id");

-- external_id is Enable Banking's entry_reference when the bank provides
-- one; when it doesn't (varies by ASPSP) bank.go falls back to a hash of
-- the transaction's other fields so re-syncing stays idempotent either way.
-- status/transaction_id are passed through verbatim from Enable Banking
-- (raw ISO 20022 entry status / the bank's own transaction id) - not
-- app-controlled enums, so deliberately left unconstrained rather than
-- guessing at every value a bank might ever send.
CREATE TABLE "bank_transactions" (
  "id" uuid PRIMARY KEY NOT NULL,
  "account_id" uuid NOT NULL REFERENCES "bank_accounts"("id") ON DELETE CASCADE,
  "external_id" varchar NOT NULL,
  "booking_date" date,
  "amount" numeric(12,2) NOT NULL,
  "currency" varchar NOT NULL,
  "credit_debit" varchar NOT NULL CHECK ("credit_debit" IN ('CRDT', 'DBIT')),
  "counterparty_name" varchar,
  "description" varchar,
  "status" varchar,
  "transaction_id" varchar,
  "balance_after_amount" numeric(12,2),
  "balance_after_currency" varchar,
  "debtor_iban" varchar,
  "creditor_iban" varchar,
  "merchant_category_code" varchar,
  "category" varchar REFERENCES "expense_categories"("name"),
  "clean_merchant_name" varchar,
  -- Whether category/clean_merchant_name were set by an explicit user edit
  -- (PATCH /bank/transactions/:id or a payment-series categorize action)
  -- rather than automatic categorization - see the
  -- bank_transactions_preserve_manual_overrides trigger below, which is the
  -- single place that rule is enforced (a resync or recategorize run just
  -- writes its best-effort value unconditionally; the trigger silently
  -- keeps the manual one instead of every write site re-implementing the
  -- same CASE WHEN).
  "category_manual" boolean NOT NULL DEFAULT false,
  "clean_merchant_name_manual" boolean NOT NULL DEFAULT false,
  -- The clustering identity key (server/categorize.go's fingerprint()) -
  -- separate from counterparty_name/clean_merchant_name, which are what a
  -- human sees. Deliberately never reassigned on resync.
  "fingerprint" varchar,
  -- Whether this transaction's category (if any) came from a
  -- MerchantPattern.Generic seed pattern (an opaque payment rail/aggregator
  -- placeholder, e.g. Autopay/BLIK) rather than a specific merchant match -
  -- see the payment-series promotion eligibility guardrail.
  "category_generic" boolean NOT NULL DEFAULT false,
  "series_id" uuid REFERENCES "payment_series"("id") ON DELETE SET NULL,
  "created_at" timestamp NOT NULL,
  UNIQUE ("account_id", "external_id")
);

CREATE INDEX "bank_transactions_account_id_idx" ON "bank_transactions" ("account_id");
CREATE INDEX "bank_transactions_series_id_idx" ON "bank_transactions" ("series_id");

-- Preserves a manual category/merchant-name edit across any later sync or
-- recategorize run - the single source of truth for "don't let an
-- automatic write clobber a user's correction," replacing three
-- independently hand-duplicated `CASE WHEN category_manual THEN ... ELSE
-- ...END` expressions that used to live in server/bank.go and
-- server/categorize.go. category/category_generic and clean_merchant_name
-- are guarded independently, since a user can correct one without the
-- other (see server/expenses.go's updateTransaction).
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION preserve_manual_transaction_overrides() RETURNS trigger AS $$
BEGIN
  IF OLD.category_manual THEN
    NEW.category := OLD.category;
    NEW.category_generic := OLD.category_generic;
  END IF;
  IF OLD.clean_merchant_name_manual THEN
    NEW.clean_merchant_name := OLD.clean_merchant_name;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
-- +goose StatementEnd

CREATE TRIGGER "bank_transactions_preserve_manual_overrides"
  BEFORE UPDATE ON "bank_transactions"
  FOR EACH ROW EXECUTE FUNCTION preserve_manual_transaction_overrides();

-- Temporary dev aid: captures the exact raw JSON Enable Banking last sent
-- back for a given call, downloadable from Settings > Development. One row
-- per kind, overwritten each time - not an audit log.
CREATE TABLE "bank_debug_responses" (
  "kind" varchar PRIMARY KEY NOT NULL,
  "body" jsonb NOT NULL,
  "created_at" timestamp NOT NULL
);

-- Per-user log of manual category corrections, kept for future review of
-- where the merchant-pattern seed (server/merchant_categories_seed.go) is
-- missing coverage - opt-out via users.share_categorization_corrections.
CREATE TABLE "category_corrections" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "counterparty_name" varchar NOT NULL,
  "description" varchar,
  "category" varchar NOT NULL REFERENCES "expense_categories"("name"),
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX "category_corrections_user_id_idx" ON "category_corrections" ("user_id");

-- A point-in-time snapshot of a reported transaction (deliberately a full
-- copy, not a join, of counterparty_name/description/category/amount/
-- currency) - a later edit or recategorization of the live transaction must
-- not silently change what was actually reported.
CREATE TABLE "transaction_reports" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "transaction_id" uuid NOT NULL UNIQUE REFERENCES "bank_transactions"("id") ON DELETE CASCADE,
  "counterparty_name" varchar,
  "description" varchar,
  "category" varchar,
  "amount" numeric(12,2),
  "currency" varchar,
  "created_at" timestamp NOT NULL DEFAULT now()
);

-- Centralizes the "resolve display name/category from the series' own
-- override, falling back to its most recent member transaction" chain that
-- used to be copy-pasted (COALESCE(NULLIF(...), ...) + JOIN LATERAL) across
-- getPaymentSeries, getLinkablePaymentSeries and enrichItems.
CREATE VIEW "payment_series_resolved" AS
SELECT
  ps.*,
  COALESCE(NULLIF(ps.clean_name, ''), rep.display_name) AS resolved_name,
  COALESCE(NULLIF(ps.category, ''), rep.category) AS resolved_category
FROM payment_series ps
LEFT JOIN LATERAL (
  SELECT COALESCE(NULLIF(t.clean_merchant_name, ''), t.counterparty_name, '') AS display_name, t.category
  FROM bank_transactions t
  WHERE t.series_id = ps.id
  ORDER BY t.booking_date DESC NULLS LAST
  LIMIT 1
) rep ON true;

-- +goose Down
DROP VIEW "payment_series_resolved";
DROP TABLE "transaction_reports";
DROP TABLE "category_corrections";
DROP TABLE "bank_debug_responses";
DROP TRIGGER "bank_transactions_preserve_manual_overrides" ON "bank_transactions";
DROP FUNCTION IF EXISTS preserve_manual_transaction_overrides();
DROP TABLE "bank_transactions";
DROP TABLE "bank_accounts";
DROP TABLE "bank_connections";
DROP TABLE "bank_auth_requests";
