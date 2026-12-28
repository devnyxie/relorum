-- +goose Up

-- The money in was logged as this refund (cash handed back), so it goes when
-- the refund is taken apart.
ALTER TABLE "refunds" ADD COLUMN "logged" boolean NOT NULL DEFAULT false;

-- Paid back in money no account here holds: cash nobody counts, a voucher.
-- There's no credit to link, only that much less spent.
CREATE TABLE "untracked_refunds" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "purchase_id" uuid NOT NULL REFERENCES "transactions" ("id") ON DELETE CASCADE,
  "amount" numeric(12,2) NOT NULL CHECK ("amount" > 0),
  "received_on" date NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "untracked_refunds_purchase_idx" ON "untracked_refunds" ("purchase_id");

CREATE OR REPLACE VIEW "refunded_totals" AS
  SELECT "purchase_id" AS "transaction_id", sum("amount") AS "amount"
  FROM (SELECT "purchase_id", "amount" FROM "refunds"
        UNION ALL
        SELECT "purchase_id", "amount" FROM "untracked_refunds") "back"
  GROUP BY "purchase_id"
  UNION ALL
  SELECT "credit_id", sum("amount") FROM "refunds" GROUP BY "credit_id";

-- +goose Down

CREATE OR REPLACE VIEW "refunded_totals" AS
  SELECT "purchase_id" AS "transaction_id", sum("amount") AS "amount" FROM "refunds" GROUP BY "purchase_id"
  UNION ALL
  SELECT "credit_id", sum("amount") FROM "refunds" GROUP BY "credit_id";
DROP TABLE "untracked_refunds";
ALTER TABLE "refunds" DROP COLUMN "logged";
