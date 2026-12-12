-- +goose Up

-- The palette colours an account may take. Indigo is goals' colour and red
-- means negative; an account in either would read as one of those beside
-- the balance.
CREATE TABLE "account_colors" (
  "key" varchar PRIMARY KEY REFERENCES "palette_colors" ("key")
);
INSERT INTO "account_colors" ("key")
SELECT "key" FROM "palette_colors" WHERE "key" NOT IN ('indigo', 'red');

UPDATE "accounts" a SET "color" = (
  SELECT c."key" FROM "account_colors" c
  JOIN "palette_colors" p ON p."key" = c."key"
  LEFT JOIN (SELECT "color", count(*) AS n FROM "accounts" WHERE "user_id" = a."user_id" GROUP BY "color") u ON u."color" = c."key"
  ORDER BY COALESCE(u.n, 0), p."position"
  LIMIT 1
)
WHERE "color" NOT IN (SELECT "key" FROM "account_colors");

ALTER TABLE "accounts" DROP CONSTRAINT "accounts_color_fkey";
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_color_fkey" FOREIGN KEY ("color") REFERENCES "account_colors" ("key");

-- The Balance card shows what's free and what goals hold side by side, so
-- there's nothing left to choose.
ALTER TABLE "users" DROP COLUMN "subtract_goals_from_balance";

-- +goose Down

ALTER TABLE "users" ADD COLUMN "subtract_goals_from_balance" boolean NOT NULL DEFAULT true;
ALTER TABLE "accounts" DROP CONSTRAINT "accounts_color_fkey";
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_color_fkey" FOREIGN KEY ("color") REFERENCES "palette_colors" ("key");
DROP TABLE "account_colors";
