-- +goose Up

-- One row per (account, balance_type) as reported by Enable Banking's
-- /accounts/{uid}/balances - an ASPSP can report several simultaneous
-- balance views for the same account (e.g. closingBooked vs
-- interimAvailable per the Berlin Group AIS convention), so balance_type
-- is part of the identity, not a column to overwrite. UNIQUE(account_id,
-- balance_type) is what SyncBank's upsert conflicts on: each sync
-- overwrites this account's current view for that type in place rather
-- than accumulating a history table, since only "the latest balance we
-- know about" is ever displayed (see server/bank/export.go).
CREATE TABLE "bank_account_balances" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "account_id" uuid NOT NULL REFERENCES "bank_accounts"("id") ON DELETE CASCADE,
  "balance_type" varchar NOT NULL,
  "amount" numeric(12,2) NOT NULL,
  "currency" varchar NOT NULL,
  -- Enable Banking's reference_date: the date the balance figure is as-of,
  -- separate from last_synced_at (when *we* fetched it). Nullable - the
  -- ASPSP only sends it for some balance_types (e.g. closingBooked), never
  -- for others (e.g. interimAvailable, which is "right now" by
  -- definition) - no sample response in this codebase confirms which, so
  -- this is modeled as optional rather than guessed at.
  "reference_date" date,
  "last_synced_at" timestamp NOT NULL,
  "created_at" timestamp NOT NULL,
  UNIQUE ("account_id", "balance_type")
);

CREATE INDEX "bank_account_balances_account_id_idx" ON "bank_account_balances" ("account_id");

-- +goose Down
DROP TABLE "bank_account_balances";
