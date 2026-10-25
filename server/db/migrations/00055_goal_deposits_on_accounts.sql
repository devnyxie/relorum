-- +goose Up

-- Money for a goal is set aside on an account: each deposit names the
-- account it stays in, in that account's currency. A goal's progress is its
-- deposits converted to the goal's currency; an account's free money is its
-- balance less what its open goals set aside. An account backing a goal
-- can't be deleted (NO ACTION) - only with its user, whose goals go too.
ALTER TABLE "goal_contributions" ADD COLUMN "account_id" uuid REFERENCES "accounts" ("id");
ALTER TABLE "goal_schedules" ADD COLUMN "account_id" uuid REFERENCES "accounts" ("id");

-- Existing deposits were in the goal's currency: they move to the user's
-- counted account in that currency holding the most, else to a new manual
-- "Savings" account holding exactly them.
CREATE TEMP TABLE "goal_backing" ON COMMIT DROP AS
SELECT g."id" AS "goal_id", g."user_id", g."currency", (
  SELECT a."id"
  FROM "accounts" a
  LEFT JOIN "bank_connections" bc ON bc."id" = a."connection_id"
  LEFT JOIN LATERAL (
    SELECT t."balance_after_amount" AS "amount" FROM "bank_transactions" t
    WHERE t."account_id" = a."id" AND t."balance_after_amount" IS NOT NULL
    ORDER BY t."booking_date" DESC NULLS LAST, t."day_seq" DESC NULLS LAST LIMIT 1
  ) tx ON true
  LEFT JOIN LATERAL (
    SELECT e."amount" FROM "account_balance_entries" e WHERE e."account_id" = a."id"
    ORDER BY e."recorded_on" DESC LIMIT 1
  ) stated ON true
  WHERE a."user_id" = g."user_id" AND a."currency" = g."currency"
    AND (a."kind" = 'manual' OR bc."id" IS NOT NULL)
  ORDER BY COALESCE(tx."amount", stated."amount", 0) DESC, a."created_at"
  LIMIT 1
) AS "account_id"
FROM "goals" g
WHERE EXISTS (SELECT 1 FROM "goal_contributions" c WHERE c."goal_id" = g."id")
   OR EXISTS (SELECT 1 FROM "goal_schedules" s WHERE s."goal_id" = g."id");

UPDATE "goal_backing" b SET "account_id" = n."id"
FROM (SELECT "user_id", "currency", gen_random_uuid() AS "id" FROM "goal_backing"
      WHERE "account_id" IS NULL GROUP BY "user_id", "currency") n
WHERE b."account_id" IS NULL AND b."user_id" = n."user_id" AND b."currency" = n."currency";

INSERT INTO "accounts" ("kind", "id", "user_id", "name", "currency", "created_at")
SELECT 'manual', b."account_id", b."user_id", 'Savings', b."currency", now()
FROM "goal_backing" b
WHERE NOT EXISTS (SELECT 1 FROM "accounts" a WHERE a."id" = b."account_id");

INSERT INTO "account_balance_entries" ("account_id", "recorded_on", "amount")
SELECT a."id", current_date, GREATEST(COALESCE(SUM(c."amount"), 0), 0)
FROM "accounts" a
JOIN "goal_backing" b ON b."account_id" = a."id"
LEFT JOIN "goal_contributions" c ON c."goal_id" = b."goal_id"
WHERE a."kind" = 'manual' AND NOT EXISTS (SELECT 1 FROM "account_balance_entries" e WHERE e."account_id" = a."id")
GROUP BY a."id";

UPDATE "goal_contributions" c SET "account_id" = b."account_id" FROM "goal_backing" b WHERE b."goal_id" = c."goal_id";
UPDATE "goal_schedules" s SET "account_id" = b."account_id" FROM "goal_backing" b WHERE b."goal_id" = s."goal_id";

DELETE FROM "goal_contributions" WHERE "amount" = 0;
ALTER TABLE "goal_contributions" ALTER COLUMN "account_id" SET NOT NULL;
ALTER TABLE "goal_contributions" ADD CONSTRAINT "goal_contributions_amount_check" CHECK ("amount" <> 0);
ALTER TABLE "goal_schedules" ALTER COLUMN "account_id" SET NOT NULL;
CREATE INDEX "goal_contributions_account_id_idx" ON "goal_contributions" ("account_id");
CREATE INDEX "goal_schedules_account_id_idx" ON "goal_schedules" ("account_id");

-- What each account holds for goals still open; a completed goal's money
-- was spent on the thing.
CREATE VIEW "account_set_aside" AS
SELECT c."account_id", SUM(c."amount") AS "amount"
FROM "goal_contributions" c
JOIN "goals" g ON g."id" = c."goal_id"
WHERE g."completed_at" IS NULL
GROUP BY c."account_id";

-- A goal's currency is chosen, not inherited.
DROP TRIGGER "goals_currency_default" ON "goals";

-- +goose Down

CREATE TRIGGER "goals_currency_default" BEFORE INSERT ON "goals"
  FOR EACH ROW EXECUTE FUNCTION "currency_default_from_user"();
DROP VIEW "account_set_aside";
DROP INDEX "goal_schedules_account_id_idx";
DROP INDEX "goal_contributions_account_id_idx";
ALTER TABLE "goal_contributions" DROP CONSTRAINT "goal_contributions_amount_check";
ALTER TABLE "goal_schedules" DROP COLUMN "account_id";
ALTER TABLE "goal_contributions" DROP COLUMN "account_id";
