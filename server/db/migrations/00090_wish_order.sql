-- +goose Up

-- One ranking per user replaces the three priority levels. It starts as the
-- list already read: saving first, then by priority, then oldest.
ALTER TABLE "wishes" ADD COLUMN "position" integer;
UPDATE "wishes" w SET "position" = r.n
FROM (
  SELECT w."id", row_number() OVER (
    PARTITION BY w."user_id"
    ORDER BY
      (COALESCE(c."held", 0) > 0 OR COALESCE(s."active", false)) DESC,
      CASE w."priority" WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END,
      w."created_at", w."id"
  ) AS n
  FROM "wishes" w
  LEFT JOIN (SELECT "wish_id", SUM("amount") AS "held" FROM "wish_contributions" GROUP BY "wish_id") c ON c."wish_id" = w."id"
  LEFT JOIN "wish_schedules" s ON s."wish_id" = w."id"
) r
WHERE r."id" = w."id";
-- Deferrable so one statement can renumber the list.
ALTER TABLE "wishes"
  ALTER COLUMN "position" SET NOT NULL,
  ADD CONSTRAINT "wishes_user_position_key" UNIQUE ("user_id", "position") DEFERRABLE INITIALLY IMMEDIATE,
  DROP COLUMN "priority";

-- A photo can stand in for the name.
ALTER TABLE "wishes" ALTER COLUMN "name" DROP NOT NULL;

-- +goose Down

UPDATE "wishes" SET "name" = 'Unnamed wish' WHERE "name" IS NULL;
ALTER TABLE "wishes" ALTER COLUMN "name" SET NOT NULL;
ALTER TABLE "wishes"
  ADD COLUMN "priority" varchar NOT NULL DEFAULT 'normal' CHECK ("priority" IN ('high', 'normal', 'low')),
  DROP COLUMN "position";
