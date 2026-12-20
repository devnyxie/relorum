-- +goose Up
-- A label rule names and categorizes what a payee charges from now on, the
-- way item_rules decide which item takes it (00075): a merchant, or the
-- bank's name for one when no merchant is known, narrowed by an optional
-- amount range. It replaces the label a payment series carried: a series is
-- only the app's guess at what repeats, invisible to the user, and a price
-- change past its band started a new one that lost the label.
CREATE TABLE "label_rules" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "merchant_id" uuid REFERENCES "merchants" ("id") ON DELETE CASCADE,
  "payee_fingerprint" text,
  -- NULL: every account.
  "account_id" uuid REFERENCES "accounts" ("id") ON DELETE CASCADE,
  "direction" varchar NOT NULL CHECK ("direction" IN ('CRDT', 'DBIT')),
  -- NULL: any currency; an amount range is always in one.
  "currency" varchar REFERENCES "currencies" ("code"),
  "amount_min" numeric(14, 2),
  "amount_max" numeric(14, 2),
  "category" varchar REFERENCES "expense_categories" ("name"),
  "title" varchar CHECK ("title" = btrim("title") AND char_length("title") BETWEEN 1 AND 120),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "label_rules_payee_check" CHECK (("merchant_id" IS NULL) <> ("payee_fingerprint" IS NULL)),
  CONSTRAINT "label_rules_amount_check" CHECK (
    ("amount_min" IS NULL) = ("amount_max" IS NULL) AND ("amount_min" IS NULL OR ("amount_min" <= "amount_max" AND "currency" IS NOT NULL))),
  CONSTRAINT "label_rules_label_check" CHECK ("category" IS NOT NULL OR "title" IS NOT NULL)
);
CREATE UNIQUE INDEX "label_rules_scope_idx" ON "label_rules"
  ("user_id", "merchant_id", "payee_fingerprint", "account_id", "direction", "currency", "amount_min", "amount_max") NULLS NOT DISTINCT;

-- Where each half of a transaction's label came from: the categorizer, a
-- rule, or the user's own edit. Each overrides the one before; a resync or
-- recategorize only rewrites 'auto'.
ALTER TABLE "transactions"
  ADD COLUMN "category_source" varchar NOT NULL DEFAULT 'auto' CHECK ("category_source" IN ('auto', 'rule', 'manual')),
  ADD COLUMN "title_source" varchar NOT NULL DEFAULT 'auto' CHECK ("title_source" IN ('auto', 'rule', 'manual')),
  ADD COLUMN "label_rule_id" uuid REFERENCES "label_rules" ("id") ON DELETE SET NULL;
CREATE INDEX "transactions_label_rule_idx" ON "transactions" ("label_rule_id") WHERE "label_rule_id" IS NOT NULL;
UPDATE "transactions" SET
  "category_source" = CASE WHEN "category_manual" THEN 'manual' ELSE 'auto' END,
  "title_source" = CASE WHEN "clean_merchant_name_manual" THEN 'manual' ELSE 'auto' END
WHERE "category_manual" OR "clean_merchant_name_manual";

-- A labelled series becomes a rule for its payee within 5% of what it has
-- charged, and the rows that still carry its label are the rule's.
ALTER TABLE "label_rules" ADD COLUMN "from_series" uuid;
INSERT INTO "label_rules" ("user_id", "merchant_id", "payee_fingerprint", "account_id", "direction", "currency",
                           "amount_min", "amount_max", "category", "title", "from_series")
SELECT ps."user_id", ps."merchant_id", CASE WHEN ps."merchant_id" IS NULL THEN ps."fingerprint" END,
       ps."account_id", ps."direction", ps."currency",
       round(COALESCE(b.lo, abs(ps."amount_mean")) * 0.95, 2), round(COALESCE(b.hi, abs(ps."amount_mean")) * 1.05, 2),
       NULLIF(ps."category", ''), NULLIF(btrim(left(ps."clean_name", 120)), ''), ps."id"
FROM "payment_series" ps
LEFT JOIN LATERAL (
  SELECT min(abs(t."amount")) AS lo, max(abs(t."amount")) AS hi FROM "transactions" t WHERE t."series_id" = ps."id"
) b ON true
WHERE (NULLIF(ps."category", '') IS NOT NULL OR NULLIF(btrim(ps."clean_name"), '') IS NOT NULL)
  AND (ps."merchant_id" IS NOT NULL OR ps."fingerprint" <> '')
ON CONFLICT DO NOTHING;
UPDATE "transactions" t SET
  "label_rule_id" = r."id",
  "category_source" = CASE WHEN t."category_source" = 'manual' AND t."category" = r."category" THEN 'rule' ELSE t."category_source" END,
  "title_source" = CASE WHEN t."title_source" = 'manual' AND t."clean_merchant_name" = r."title" THEN 'rule' ELSE t."title_source" END
FROM "label_rules" r
WHERE r."from_series" = t."series_id"
  AND ((t."category_source" = 'manual' AND t."category" = r."category")
    OR (t."title_source" = 'manual' AND t."clean_merchant_name" = r."title"));
ALTER TABLE "label_rules" DROP COLUMN "from_series";

ALTER TABLE "transactions" DROP COLUMN "category_manual", DROP COLUMN "clean_merchant_name_manual";

-- A series' name and category are its latest transaction's, which rules
-- now keep labelled.
DROP VIEW "payment_series_resolved";
ALTER TABLE "payment_series" DROP COLUMN "category", DROP COLUMN "clean_name";
CREATE VIEW "payment_series_resolved" AS
SELECT
  ps.*,
  COALESCE(rep.display_name, '') AS resolved_name,
  COALESCE(rep.category, '') AS resolved_category
FROM payment_series ps
LEFT JOIN LATERAL (
  SELECT COALESCE(NULLIF(t.clean_merchant_name, ''), t.counterparty_name, '') AS display_name, t.category
  FROM transactions t
  WHERE t.series_id = ps.id
  ORDER BY t.booking_date DESC NULLS LAST
  LIMIT 1
) rep ON true;

-- One relabel of many transactions at once, kept so it can be undone: the
-- rule it made or changed, and the label before it of every row it matched,
-- picked or left out.
CREATE TABLE "label_batches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "rule_id" uuid REFERENCES "label_rules" ("id") ON DELETE SET NULL,
  -- The batch made the rule; otherwise the rule's label before it.
  "rule_created" boolean NOT NULL DEFAULT false,
  "rule_prev_category" varchar,
  "rule_prev_title" varchar,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE "label_batch_rows" (
  "batch_id" uuid NOT NULL REFERENCES "label_batches" ("id") ON DELETE CASCADE,
  "transaction_id" uuid NOT NULL REFERENCES "transactions" ("id") ON DELETE CASCADE,
  "picked" boolean NOT NULL,
  "prev_category" varchar,
  "prev_category_source" varchar NOT NULL,
  "prev_title" varchar,
  "prev_title_source" varchar NOT NULL,
  "prev_label_rule_id" uuid,
  PRIMARY KEY ("batch_id", "transaction_id")
);
CREATE INDEX "label_batch_rows_transaction_idx" ON "label_batch_rows" ("transaction_id");

-- +goose Down
DROP TABLE "label_batch_rows";
DROP TABLE "label_batches";

DROP VIEW "payment_series_resolved";
ALTER TABLE "payment_series"
  ADD COLUMN "category" varchar REFERENCES "expense_categories" ("name"),
  ADD COLUMN "clean_name" varchar;
UPDATE "payment_series" ps SET "category" = r."category", "clean_name" = r."title"
FROM (
  SELECT DISTINCT ON (t."series_id") t."series_id", lr."category", lr."title"
  FROM "transactions" t JOIN "label_rules" lr ON lr."id" = t."label_rule_id"
  WHERE t."series_id" IS NOT NULL
  ORDER BY t."series_id", t."booking_date" DESC NULLS LAST
) r
WHERE ps."id" = r."series_id";
CREATE VIEW "payment_series_resolved" AS
SELECT
  ps.*,
  COALESCE(NULLIF(ps.clean_name, ''), rep.display_name, '') AS resolved_name,
  COALESCE(NULLIF(ps.category, ''), rep.category, '') AS resolved_category
FROM payment_series ps
LEFT JOIN LATERAL (
  SELECT COALESCE(NULLIF(t.clean_merchant_name, ''), t.counterparty_name, '') AS display_name, t.category
  FROM transactions t
  WHERE t.series_id = ps.id
  ORDER BY t.booking_date DESC NULLS LAST
  LIMIT 1
) rep ON true;

ALTER TABLE "transactions"
  ADD COLUMN "category_manual" boolean NOT NULL DEFAULT false,
  ADD COLUMN "clean_merchant_name_manual" boolean NOT NULL DEFAULT false;
UPDATE "transactions" SET
  "category_manual" = "category_source" <> 'auto',
  "clean_merchant_name_manual" = "title_source" <> 'auto';
DROP INDEX "transactions_label_rule_idx";
ALTER TABLE "transactions" DROP COLUMN "label_rule_id", DROP COLUMN "title_source", DROP COLUMN "category_source";

DROP TABLE "label_rules";
