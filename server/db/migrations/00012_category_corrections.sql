-- +goose Up
ALTER TABLE "bank_transactions" ADD COLUMN "category_manual" boolean NOT NULL DEFAULT false;

CREATE TABLE "category_corrections" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "counterparty_name" varchar NOT NULL,
  "description" varchar,
  "category" varchar NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now()
);

ALTER TABLE "users" ADD COLUMN "share_categorization_corrections" boolean NOT NULL DEFAULT true;

-- +goose Down
DROP TABLE "category_corrections";
ALTER TABLE "bank_transactions" DROP COLUMN "category_manual";
ALTER TABLE "users" DROP COLUMN "share_categorization_corrections";
