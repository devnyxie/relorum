-- +goose Up

-- Splits the single "name" column into first_name/last_name - needed by the
-- Overview page's "Good evening, {first name}" greeting, which has no
-- reasonable way to derive a first name from an unstructured full-name
-- string. Backfills from the existing column: everything before the first
-- space becomes first_name, everything after becomes last_name (a
-- single-word name like "Tim" becomes first_name="Tim", last_name="").
ALTER TABLE "users" ADD COLUMN "first_name" varchar;
ALTER TABLE "users" ADD COLUMN "last_name" varchar;

UPDATE "users" SET
  "first_name" = CASE WHEN position(' ' IN "name") > 0 THEN split_part("name", ' ', 1) ELSE "name" END,
  "last_name" = CASE WHEN position(' ' IN "name") > 0 THEN substring("name" FROM position(' ' IN "name") + 1) ELSE '' END;

ALTER TABLE "users" ALTER COLUMN "first_name" SET NOT NULL;
ALTER TABLE "users" ALTER COLUMN "last_name" SET NOT NULL;
ALTER TABLE "users" DROP COLUMN "name";

-- +goose Down
ALTER TABLE "users" ADD COLUMN "name" varchar;
UPDATE "users" SET "name" = trim(concat_ws(' ', "first_name", "last_name"));
ALTER TABLE "users" ALTER COLUMN "name" SET NOT NULL;
ALTER TABLE "users" DROP COLUMN "first_name";
ALTER TABLE "users" DROP COLUMN "last_name";
