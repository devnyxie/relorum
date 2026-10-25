-- +goose Up

-- A cushion the user set keeps the currency they set it in, like every other
-- amount, so switching the display currency converts nothing stored. No row
-- means automatic (a share of a typical month's spending).
CREATE TABLE "flexible_cushions" (
  "user_id" uuid PRIMARY KEY REFERENCES "users" ("id") ON DELETE CASCADE,
  "amount" numeric(12,2) NOT NULL CHECK ("amount" >= 0),
  "currency" varchar(3) NOT NULL REFERENCES "currencies" ("code")
);

INSERT INTO "flexible_cushions" ("user_id", "amount", "currency")
SELECT "id", "flexible_cushion", "currency" FROM "users" WHERE "flexible_cushion" IS NOT NULL;

ALTER TABLE "users" DROP COLUMN "flexible_cushion";

-- +goose Down

ALTER TABLE "users" ADD COLUMN "flexible_cushion" numeric(12,2)
  CHECK ("flexible_cushion" IS NULL OR "flexible_cushion" >= 0);
UPDATE "users" u SET "flexible_cushion" = round(c."amount" * COALESCE(fx_rate(c."currency", u."currency", current_date), 1), 2)
FROM "flexible_cushions" c WHERE c."user_id" = u."id";
DROP TABLE "flexible_cushions";
