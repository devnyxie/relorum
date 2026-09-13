-- +goose Up

-- Enable Banking's balance objects carry a `name` (the ASPSP's own label for
-- that balance view, e.g. "Available Balance") alongside balance_type -
-- previously discarded on sync because AccountBalance didn't model it (see
-- server/bank/enablebanking.go). Nullable: older rows synced before this
-- column existed have no way to backfill it short of a live re-sync.
ALTER TABLE "bank_account_balances" ADD COLUMN "name" varchar;

-- +goose Down
ALTER TABLE "bank_account_balances" DROP COLUMN "name";
