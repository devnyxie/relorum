-- +goose Up

-- Enable Banking only ever hands back an account's full details (product
-- name, postal address, cash_account_type, identification hashes, ...)
-- once, inline in the POST /sessions response at connect time - there's no
-- GET /accounts/{id} endpoint to re-fetch them later (confirmed: 404s
-- against the real API), and re-fetching GET /sessions/{id} only returns a
-- reduced accounts_data shape (uid + hashes, none of the rich fields). So
-- that raw per-account object has to be captured now or never - see
-- exportEnableBanking in server/export.go, which reads it back out later.
ALTER TABLE "bank_accounts" ADD COLUMN "info" jsonb;

-- +goose Down
ALTER TABLE "bank_accounts" DROP COLUMN "info";
