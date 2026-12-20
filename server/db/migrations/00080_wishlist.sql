-- +goose Up

-- Goals become the wishlist. A wish is something the user wants: wanted
-- while nothing is set aside for it, saving once money is (its
-- contributions and auto-save are the goal ledger that was), and decided
-- once bought or let go. The stage is derived from those rows, never
-- stored. Savings that buy nothing (an emergency fund) are a wish that's
-- never bought.
ALTER TABLE "goals" RENAME TO "wishes";
ALTER TABLE "goal_contributions" RENAME TO "wish_contributions";
ALTER TABLE "wish_contributions" RENAME COLUMN "goal_id" TO "wish_id";
ALTER TABLE "goal_schedules" RENAME TO "wish_schedules";
ALTER TABLE "wish_schedules" RENAME COLUMN "goal_id" TO "wish_id";

-- +goose StatementBegin
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conname, conrelid::regclass AS tbl FROM pg_constraint
           WHERE conrelid IN ('wishes'::regclass, 'wish_contributions'::regclass, 'wish_schedules'::regclass) AND conname LIKE 'goal%' LOOP
    EXECUTE format('ALTER TABLE %s RENAME CONSTRAINT %I TO %I', r.tbl, r.conname,
      replace(replace(replace(r.conname, 'goal_id', 'wish_id'), 'goals_', 'wishes_'), 'goal_', 'wish_'));
  END LOOP;
  FOR r IN SELECT indexname FROM pg_indexes
           WHERE tablename IN ('wishes', 'wish_contributions', 'wish_schedules') AND indexname LIKE 'goal%'
             AND indexname NOT IN (SELECT conname FROM pg_constraint) LOOP
    EXECUTE format('ALTER INDEX %I RENAME TO %I', r.indexname,
      replace(replace(replace(r.indexname, 'goal_id', 'wish_id'), 'goals_', 'wishes_'), 'goal_', 'wish_'));
  END LOOP;
END $$;
-- +goose StatementEnd

ALTER TABLE "wishes"
  ADD COLUMN "notes" varchar CHECK (char_length("notes") <= 1000),
  ADD COLUMN "url" varchar CHECK ("url" ~* '^https?://'),
  ADD COLUMN "priority" varchar NOT NULL DEFAULT 'normal' CHECK ("priority" IN ('high', 'normal', 'low')),
  -- Cooling-off: the user asked to wait until this day before buying.
  ADD COLUMN "decide_after" date,
  ADD CONSTRAINT "wishes_name_check" CHECK (btrim("name") <> ''),
  ADD CONSTRAINT "wishes_icon_key_check" CHECK ("icon_key" ~ '^[a-z]+:[a-z0-9_-]+$'),
  ADD CONSTRAINT "wishes_one_icon_check" CHECK ("icon_key" IS NULL OR "custom_icon_id" IS NULL),
  ADD CONSTRAINT "wishes_id_user_key" UNIQUE ("id", "user_id");

-- What it costs, as the user saw it over time, in the wish's currency. The
-- current price is the newest row (wish_price_now); one per day, so a
-- correction the same day replaces it. Replaces the goal's single target.
CREATE TABLE "wish_prices" (
  "wish_id" uuid NOT NULL REFERENCES "wishes" ("id") ON DELETE CASCADE,
  "recorded_on" date NOT NULL,
  "amount" numeric(12,2) NOT NULL CHECK ("amount" > 0),
  PRIMARY KEY ("wish_id", "recorded_on")
);

INSERT INTO "wish_prices" ("wish_id", "recorded_on", "amount")
SELECT "id", "created_at"::date, "target" FROM "wishes" WHERE "target" > 0;

CREATE VIEW "wish_price_now" AS
SELECT DISTINCT ON ("wish_id") "wish_id", "amount", "recorded_on"
FROM "wish_prices"
ORDER BY "wish_id", "recorded_on" DESC;

-- How a wish ended: bought (optionally the purchase itself, and the item
-- tracking it since) or let go. Open is the absence of a row.
CREATE TABLE "wish_outcomes" (
  "wish_id" uuid PRIMARY KEY,
  "user_id" uuid NOT NULL,
  "kind" varchar NOT NULL CHECK ("kind" IN ('bought', 'dropped')),
  "decided_on" date NOT NULL,
  "transaction_id" uuid UNIQUE REFERENCES "transactions" ("id") ON DELETE SET NULL,
  "item_id" uuid UNIQUE,
  FOREIGN KEY ("wish_id", "user_id") REFERENCES "wishes" ("id", "user_id") ON DELETE CASCADE,
  FOREIGN KEY ("item_id", "user_id") REFERENCES "tracked_items" ("id", "user_id") ON DELETE SET NULL ("item_id"),
  CHECK ("kind" = 'bought' OR ("transaction_id" IS NULL AND "item_id" IS NULL))
);

INSERT INTO "wish_outcomes" ("wish_id", "user_id", "kind", "decided_on")
SELECT "id", "user_id", 'bought', "completed_at"::date FROM "wishes" WHERE "completed_at" IS NOT NULL;

-- What each account holds for wishes still open; a decided wish's money was
-- spent on it, or released when it was let go.
DROP VIEW "account_set_aside";
CREATE VIEW "account_set_aside" AS
SELECT c."account_id", SUM(c."amount") AS "amount"
FROM "wish_contributions" c
WHERE NOT EXISTS (SELECT 1 FROM "wish_outcomes" o WHERE o."wish_id" = c."wish_id")
GROUP BY c."account_id";

ALTER TABLE "wishes" DROP COLUMN "target", DROP COLUMN "completed_at";

-- +goose Down

ALTER TABLE "wishes" ADD COLUMN "target" numeric(12,2), ADD COLUMN "completed_at" timestamp;
UPDATE "wishes" w SET "target" = p."amount" FROM "wish_price_now" p WHERE p."wish_id" = w."id";
UPDATE "wishes" w SET "completed_at" = o."decided_on" FROM "wish_outcomes" o WHERE o."wish_id" = w."id" AND o."kind" = 'bought';
-- Wishes that were let go have no goal equivalent.
DELETE FROM "wishes" w USING "wish_outcomes" o WHERE o."wish_id" = w."id" AND o."kind" = 'dropped';

DROP VIEW "account_set_aside";
CREATE VIEW "account_set_aside" AS
SELECT c."account_id", SUM(c."amount") AS "amount"
FROM "wish_contributions" c
JOIN "wishes" g ON g."id" = c."wish_id"
WHERE g."completed_at" IS NULL
GROUP BY c."account_id";

DROP TABLE "wish_outcomes";
DROP VIEW "wish_price_now";
DROP TABLE "wish_prices";

ALTER TABLE "wishes"
  DROP CONSTRAINT "wishes_id_user_key",
  DROP CONSTRAINT "wishes_one_icon_check",
  DROP CONSTRAINT "wishes_icon_key_check",
  DROP CONSTRAINT "wishes_name_check",
  DROP COLUMN "decide_after",
  DROP COLUMN "priority",
  DROP COLUMN "url",
  DROP COLUMN "notes";

-- +goose StatementBegin
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conname, conrelid::regclass AS tbl FROM pg_constraint
           WHERE conrelid IN ('wishes'::regclass, 'wish_contributions'::regclass, 'wish_schedules'::regclass) AND conname LIKE 'wish%' LOOP
    EXECUTE format('ALTER TABLE %s RENAME CONSTRAINT %I TO %I', r.tbl, r.conname,
      replace(replace(replace(r.conname, 'wish_id', 'goal_id'), 'wishes_', 'goals_'), 'wish_', 'goal_'));
  END LOOP;
  FOR r IN SELECT indexname FROM pg_indexes
           WHERE tablename IN ('wishes', 'wish_contributions', 'wish_schedules') AND indexname LIKE 'wish%'
             AND indexname NOT IN (SELECT conname FROM pg_constraint) LOOP
    EXECUTE format('ALTER INDEX %I RENAME TO %I', r.indexname,
      replace(replace(replace(r.indexname, 'wish_id', 'goal_id'), 'wishes_', 'goals_'), 'wish_', 'goal_'));
  END LOOP;
END $$;
-- +goose StatementEnd

ALTER TABLE "wish_schedules" RENAME COLUMN "wish_id" TO "goal_id";
ALTER TABLE "wish_schedules" RENAME TO "goal_schedules";
ALTER TABLE "wish_contributions" RENAME COLUMN "wish_id" TO "goal_id";
ALTER TABLE "wish_contributions" RENAME TO "goal_contributions";
ALTER TABLE "wishes" RENAME TO "goals";
