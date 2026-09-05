-- +goose Up

-- payment_series is the persisted "these transactions are the same
-- recurring payment" answer - computed once per newly-synced transaction
-- (server/payment_series.go), not recomputed live per request. Every
-- consumer (the item-linking picker, per-user categorization overrides, the
-- proactive suggestion feed) reads this table instead of independently
-- re-deriving grouping with its own rule. See docs/ideas/pattern-recognizer.md.
--
-- direction/currency/fingerprint together pin identity; amount_mean is a
-- running mean (Welford's algorithm, not a stored list of amounts) so a
-- legitimately variable-amount bill can still cluster into one series via
-- amountToleranceRatio instead of forming a new series per exact amount.
-- direction shares the same 'CRDT'/'DBIT' domain as
-- bank_transactions.credit_debit (it's the same ISO 20022 indicator,
-- carried straight through by attachTransactionToSeries) rather than an
-- independently-spelled value.
--
-- No item_id column here: which item (if any) a series backs is recorded
-- once, on tracked_items.series_id - see 00004_tracked_items.sql. Storing
-- the link on both sides was a real bug source (two FKs encoding one 1:1
-- relationship, kept in sync only by application code); the one-item-per-
-- series/one-series-per-item invariant is now a single partial unique
-- index instead.
CREATE TABLE "payment_series" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "fingerprint" varchar NOT NULL,
  "direction" varchar NOT NULL CHECK ("direction" IN ('CRDT', 'DBIT')),
  "currency" varchar NOT NULL,
  "amount_mean" numeric(12,2) NOT NULL,
  "amount_stddev" numeric(12,2) NOT NULL DEFAULT 0,
  "occurrence_count" integer NOT NULL DEFAULT 1,
  "first_seen" date NOT NULL,
  "last_seen" date NOT NULL,
  "avg_interval_days" numeric,
  "confidence" real NOT NULL DEFAULT 0,
  -- 'pending': not yet confident/resolved enough to surface.
  -- 'suggested': promoted into the proactive feed (promotionEligible).
  -- 'dismissed': user said "not a real recurring payment" - sticky.
  -- 'categorized': user resolved the category without tracking an item.
  -- 'tracked': backing a real tracked_items row.
  "status" varchar NOT NULL DEFAULT 'pending'
    CHECK ("status" IN ('pending', 'suggested', 'dismissed', 'categorized', 'tracked')),
  "category" varchar REFERENCES "expense_categories"("name"),
  "clean_name" varchar,
  "representative_creditor_iban" varchar,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE TRIGGER "payment_series_set_updated_at"
  BEFORE UPDATE ON "payment_series"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX "payment_series_user_status_idx" ON "payment_series" ("user_id", "status");
-- Matches attachTransactionToSeries's own lookup exactly (user_id +
-- fingerprint + currency + direction) - the hot path run once per newly
-- synced transaction.
CREATE INDEX "payment_series_lookup_idx" ON "payment_series" ("user_id", "fingerprint", "currency", "direction");

-- +goose Down
DROP TABLE "payment_series";
