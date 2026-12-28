-- +goose Up

-- How much of a purchase an incoming payment paid back: a shop's refund, or
-- someone covering it. Neither row changes; readers of spending count what's
-- left (refunded_totals). Both are the same user's, in one currency, and
-- amounts never exceed either side (server/refunds).
CREATE TABLE "refunds" (
  "credit_id" uuid NOT NULL REFERENCES "transactions" ("id") ON DELETE CASCADE,
  "purchase_id" uuid NOT NULL REFERENCES "transactions" ("id") ON DELETE CASCADE,
  "amount" numeric(12,2) NOT NULL CHECK ("amount" > 0),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("credit_id", "purchase_id"),
  CHECK ("credit_id" <> "purchase_id")
);
CREATE INDEX "refunds_purchase_idx" ON "refunds" ("purchase_id");

-- Pairs the user took apart, so the bank's reference doesn't link them again.
CREATE TABLE "refund_dismissals" (
  "credit_id" uuid NOT NULL REFERENCES "transactions" ("id") ON DELETE CASCADE,
  "purchase_id" uuid NOT NULL REFERENCES "transactions" ("id") ON DELETE CASCADE,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("credit_id", "purchase_id")
);
CREATE INDEX "refund_dismissals_purchase_idx" ON "refund_dismissals" ("purchase_id");

-- A transaction is only ever on one side, so this is one row each.
CREATE VIEW "refunded_totals" AS
  SELECT "purchase_id" AS "transaction_id", sum("amount") AS "amount" FROM "refunds" GROUP BY "purchase_id"
  UNION ALL
  SELECT "credit_id", sum("amount") FROM "refunds" GROUP BY "credit_id";

-- +goose Down

DROP VIEW "refunded_totals";
DROP TABLE "refund_dismissals";
DROP TABLE "refunds";
