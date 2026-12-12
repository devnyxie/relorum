-- +goose Up

-- The app's colours, in the order new rows take them: keys into Apple's
-- system palette (the frontend's --tag-* tokens), so they follow light and
-- dark mode. Tags and accounts reference it instead of each repeating the
-- list in a CHECK.
CREATE TABLE "palette_colors" (
  "key" varchar PRIMARY KEY,
  "position" integer NOT NULL UNIQUE
);
INSERT INTO "palette_colors" ("key", "position") VALUES
  ('blue', 1), ('orange', 2), ('green', 3), ('pink', 4), ('purple', 5), ('teal', 6), ('yellow', 7),
  ('indigo', 8), ('red', 9), ('mint', 10), ('cyan', 11), ('brown', 12), ('gray', 13);

ALTER TABLE "tags" DROP CONSTRAINT "tags_color_check";
ALTER TABLE "tags" ADD CONSTRAINT "tags_color_fkey" FOREIGN KEY ("color") REFERENCES "palette_colors" ("key");

-- Each account keeps one colour wherever it shows (goal bars, the balance
-- breakdown), chosen by its owner; existing ones take the palette in the
-- order they were added.
ALTER TABLE "accounts" ADD COLUMN "color" varchar REFERENCES "palette_colors" ("key");
UPDATE "accounts" a SET "color" = p."key"
FROM (
  SELECT "id", (row_number() OVER (PARTITION BY "user_id" ORDER BY "created_at", "id") - 1) % 13 + 1 AS "position"
  FROM "accounts"
) n
JOIN "palette_colors" p ON p."position" = n."position"
WHERE a."id" = n."id";
ALTER TABLE "accounts" ALTER COLUMN "color" SET NOT NULL;

-- +goose Down

ALTER TABLE "accounts" DROP COLUMN "color";
ALTER TABLE "tags" DROP CONSTRAINT "tags_color_fkey";
ALTER TABLE "tags" ADD CONSTRAINT "tags_color_check" CHECK ("color" IN (
  'red', 'orange', 'yellow', 'green', 'mint', 'teal', 'cyan',
  'blue', 'indigo', 'purple', 'pink', 'brown', 'gray'
));
DROP TABLE "palette_colors";
