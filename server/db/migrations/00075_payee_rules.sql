-- +goose Up
-- An item follows a payee - a merchant, or the bank's name for one when no
-- merchant is known - instead of a detected payment series: the series is
-- only the app's guess at what repeats, and a payment that lands in another
-- one (a BLIK top-up, a recurring card charge) used to slip past. An amount
-- range narrows it to one thing the payee charges for (Claude Pro, not
-- Telegram, both from Google Play; rent, not the other bills paid through
-- Autopay). Without one the item takes everything from the payee. With
-- check_each it takes nothing on its own: each new charge asks, until
-- enough yeses in a row (confirmed) make it automatic. A charge outside the
-- range asks too, unless the user said not to (ask_outside).
ALTER TABLE "item_rules"
  ADD COLUMN "payee_fingerprint" text,
  ADD COLUMN "amount_min" numeric(14, 2),
  ADD COLUMN "amount_max" numeric(14, 2),
  ADD COLUMN "check_each" boolean NOT NULL DEFAULT false,
  ADD COLUMN "confirmed" integer NOT NULL DEFAULT 0,
  ADD COLUMN "ask_outside" boolean NOT NULL DEFAULT true;

ALTER TABLE "item_rules" DROP CONSTRAINT "item_rules_check";
ALTER TABLE "item_rules" DROP CONSTRAINT "item_rules_kind_check";
ALTER TABLE "item_rules" DROP CONSTRAINT "item_rules_account_check";
DROP INDEX "item_rules_series_idx";
DROP INDEX "item_rules_merchant_idx";

-- A followed bill becomes its payee, within 5% of what it has charged.
UPDATE "item_rules" r SET
  "merchant_id" = ps."merchant_id",
  "payee_fingerprint" = CASE WHEN ps."merchant_id" IS NULL THEN ps."fingerprint" END,
  "account_id" = ps."account_id",
  "amount_min" = round(COALESCE(b.lo, ps."amount_mean") * 0.95, 2),
  "amount_max" = round(COALESCE(b.hi, ps."amount_mean") * 1.05, 2)
FROM "payment_series" ps
LEFT JOIN LATERAL (
  SELECT min(abs(t."amount")) AS lo, max(abs(t."amount")) AS hi
  FROM "transactions" t WHERE t."series_id" = ps."id" AND t."credit_debit" = 'DBIT'
) b ON true
WHERE r."kind" = 'series' AND ps."id" = r."series_id";

-- A followed bill took its item's name; it goes back to its own.
UPDATE "payment_series" ps SET "clean_name" = NULL
FROM "item_rules" r JOIN "tracked_items" ti ON ti."id" = r."item_id"
WHERE r."series_id" = ps."id" AND ps."clean_name" = ti."name";

ALTER TABLE "item_rules" DROP COLUMN "series_id";
ALTER TABLE "item_rules" DROP COLUMN "kind";

-- A bill item fed only by charges picked one by one, all from one payee,
-- meant that payee all along: it follows it now, so new charges arrive.
INSERT INTO "item_rules" ("item_id", "user_id", "merchant_id", "payee_fingerprint", "account_id", "amount_min", "amount_max")
SELECT ti."id", ti."user_id",
       min(ps."merchant_id"::text)::uuid,
       CASE WHEN bool_and(ps."merchant_id" IS NULL) THEN min(ps."fingerprint") END,
       CASE WHEN count(DISTINCT t."account_id") = 1 THEN min(t."account_id"::text)::uuid END,
       round(min(abs(t."amount")) * 0.95, 2),
       round(max(abs(t."amount")) * 1.05, 2)
FROM "tracked_items" ti
JOIN "item_events" e ON e."item_id" = ti."id"
JOIN "transactions" t ON t."id" = e."transaction_id"
JOIN "payment_series" ps ON ps."id" = t."series_id"
WHERE ti."type" IN ('subscription', 'obligation')
  AND NOT EXISTS (SELECT 1 FROM "item_rules" r WHERE r."item_id" = ti."id")
GROUP BY ti."id", ti."user_id"
HAVING count(DISTINCT COALESCE(ps."merchant_id"::text, ps."fingerprint")) = 1;

ALTER TABLE "item_rules"
  ADD CONSTRAINT "item_rules_payee_check" CHECK (("merchant_id" IS NULL) <> ("payee_fingerprint" IS NULL)),
  ADD CONSTRAINT "item_rules_amount_check" CHECK (
    ("amount_min" IS NULL) = ("amount_max" IS NULL) AND ("amount_min" IS NULL OR "amount_min" <= "amount_max")),
  ADD CONSTRAINT "item_rules_confirmed_check" CHECK ("confirmed" >= 0);
-- One rule per item and payee (on an account, or every account).
CREATE UNIQUE INDEX "item_rules_item_payee_idx" ON "item_rules" ("item_id", "merchant_id", "payee_fingerprint", "account_id") NULLS NOT DISTINCT;
CREATE INDEX "item_rules_merchant_idx" ON "item_rules" ("user_id", "merchant_id") WHERE "merchant_id" IS NOT NULL;
CREATE INDEX "item_rules_fingerprint_idx" ON "item_rules" ("user_id", "payee_fingerprint") WHERE "payee_fingerprint" IS NOT NULL;

-- +goose Down
-- Back to bills and shops: a whole-payee rule on a merchant is a shop
-- again; ranged and name-only rules have no older form and go.
DROP INDEX "item_rules_fingerprint_idx";
DROP INDEX "item_rules_merchant_idx";
DROP INDEX "item_rules_item_payee_idx";
DELETE FROM "item_rules" WHERE "merchant_id" IS NULL OR "amount_min" IS NOT NULL OR "check_each";
ALTER TABLE "item_rules"
  DROP CONSTRAINT "item_rules_payee_check",
  DROP CONSTRAINT "item_rules_amount_check",
  DROP CONSTRAINT "item_rules_confirmed_check",
  DROP COLUMN "payee_fingerprint",
  DROP COLUMN "amount_min",
  DROP COLUMN "amount_max",
  DROP COLUMN "check_each",
  DROP COLUMN "confirmed",
  DROP COLUMN "ask_outside",
  ADD COLUMN "kind" varchar NOT NULL DEFAULT 'merchant' CHECK ("kind" IN ('series', 'merchant')),
  ADD COLUMN "series_id" uuid REFERENCES "payment_series"("id") ON DELETE CASCADE;
ALTER TABLE "item_rules" ALTER COLUMN "kind" DROP DEFAULT;
ALTER TABLE "item_rules"
  ADD CONSTRAINT "item_rules_check" CHECK (("kind" = 'series' AND "series_id" IS NOT NULL AND "merchant_id" IS NULL)
      OR ("kind" = 'merchant' AND "merchant_id" IS NOT NULL AND "series_id" IS NULL)),
  ADD CONSTRAINT "item_rules_account_check" CHECK ("kind" = 'merchant' OR "account_id" IS NULL);
CREATE UNIQUE INDEX "item_rules_series_idx" ON "item_rules" ("series_id") WHERE "series_id" IS NOT NULL;
CREATE UNIQUE INDEX "item_rules_merchant_idx" ON "item_rules" ("user_id", "merchant_id", "account_id") NULLS NOT DISTINCT
  WHERE "merchant_id" IS NOT NULL;
