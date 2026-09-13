-- +goose Up

-- Composite indexes backing the 4 user-sortable/filterable columns on
-- bank_transactions (see server/expenses/expenses.go sortSpecs).
-- account_id leads each index because bank_transactions has no direct
-- user_id column - every query reaches the user by joining through
-- bank_accounts/bank_connections, and accounts-per-user is small, so an
-- index rooted at account_id is what Postgres actually rides once a
-- WHERE + ORDER BY combine, rather than a full-table scan.
CREATE INDEX "bank_transactions_account_date_idx"
  ON "bank_transactions" ("account_id", "booking_date" DESC NULLS LAST, "id" DESC);

CREATE INDEX "bank_transactions_account_amount_idx"
  ON "bank_transactions" ("account_id", "amount" DESC, "id" DESC);

CREATE INDEX "bank_transactions_account_category_idx"
  ON "bank_transactions" ("account_id", "category", "id");

-- Merchant sort rides this functional index; the free-text ILIKE '%q%'
-- search filter is a substring scan no btree can accelerate (pg_trgm
-- would, but isn't enabled anywhere in this repo - deliberately left as
-- a follow-up, not a blocker, given expected per-user transaction
-- volumes).
CREATE INDEX "bank_transactions_account_merchant_idx"
  ON "bank_transactions" ("account_id", (COALESCE("clean_merchant_name", "counterparty_name")), "id");

-- +goose Down
DROP INDEX "bank_transactions_account_date_idx";
DROP INDEX "bank_transactions_account_amount_idx";
DROP INDEX "bank_transactions_account_category_idx";
DROP INDEX "bank_transactions_account_merchant_idx";
