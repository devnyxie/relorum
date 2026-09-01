-- +goose Up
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

-- +goose Down
DROP TABLE "transaction_reports";
