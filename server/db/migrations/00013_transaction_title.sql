-- +goose Up
ALTER TABLE "bank_transactions" ADD COLUMN "clean_merchant_name_manual" boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE "bank_transactions" DROP COLUMN "clean_merchant_name_manual";
