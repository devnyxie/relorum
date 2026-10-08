-- +goose Up

-- Item categories (one fixed, app-wide list, exactly one per item) become
-- user-owned tags: optional, any number per item, named and coloured by the
-- user. Expense categories (expense_categories, bank_transactions.category,
-- item bindings' binding_category) are a different concept and untouched.
--
-- color is a key into the app's palette (Apple's system colours), not a hex
-- value, so the frontend can render it correctly in light and dark mode.
CREATE TABLE "tags" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "name" varchar NOT NULL CHECK (length(btrim("name")) > 0),
  "color" varchar NOT NULL CHECK ("color" IN (
    'red', 'orange', 'yellow', 'green', 'mint', 'teal', 'cyan',
    'blue', 'indigo', 'purple', 'pink', 'brown', 'gray'
  )),
  "created_at" timestamp NOT NULL DEFAULT now(),
  -- Target of item_tags' composite foreign key below.
  UNIQUE ("id", "user_id")
);

-- "Car" and "car" are the same tag to a person.
CREATE UNIQUE INDEX "tags_user_name_idx" ON "tags" ("user_id", lower("name"));

-- Lets item_tags reference (item, owner) as a pair, the same way it does tags.
ALTER TABLE "tracked_items" ADD CONSTRAINT "tracked_items_id_user_id_key" UNIQUE ("id", "user_id");

-- user_id is carried so both foreign keys can include it: the schema itself
-- guarantees an item is only ever tagged with its own owner's tags.
CREATE TABLE "item_tags" (
  "item_id" uuid NOT NULL,
  "tag_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  PRIMARY KEY ("item_id", "tag_id"),
  FOREIGN KEY ("item_id", "user_id") REFERENCES "tracked_items" ("id", "user_id") ON DELETE CASCADE,
  FOREIGN KEY ("tag_id", "user_id") REFERENCES "tags" ("id", "user_id") ON DELETE CASCADE
);

CREATE INDEX "item_tags_tag_id_idx" ON "item_tags" ("tag_id");

-- Each category a user actually has items in becomes one of their tags,
-- keeping its name, with a colour picked per old category.
INSERT INTO "tags" ("id", "user_id", "name", "color")
SELECT gen_random_uuid(), used.user_id, used.category,
  CASE used.category
    WHEN 'Household' THEN 'orange'
    WHEN 'Health & care' THEN 'pink'
    WHEN 'Digital' THEN 'indigo'
    WHEN 'Home & tech' THEN 'teal'
    WHEN 'Finance' THEN 'green'
    WHEN 'Transport' THEN 'blue'
    ELSE 'gray'
  END
FROM (SELECT DISTINCT "user_id", "category" FROM "tracked_items") used;

INSERT INTO "item_tags" ("item_id", "tag_id", "user_id")
SELECT ti.id, t.id, ti.user_id
FROM "tracked_items" ti
JOIN "tags" t ON t.user_id = ti.user_id AND t.name = ti.category;

DROP VIEW "tracked_items_full";

ALTER TABLE "tracked_items" DROP COLUMN "category";
DROP TABLE "item_categories";

CREATE VIEW "tracked_items_full" AS
SELECT
  ti.id, ti.user_id, ti.name, ti.type, ti.page, ti.price, ti.series_id, ti.created_at,
  cs.interval_days AS cadence_interval_days,
  cs.last_logged AS cadence_last_logged,
  cs.predicted_next AS cadence_predicted_next,
  sp.interval_min_days,
  sp.interval_max_days,
  sp.last_logged AS stock_last_logged,
  sp.predicted_next AS stock_predicted_next,
  ti.binding_kind, ti.binding_category, ti.binding_merchant_id, ti.binding_keyword,
  ti.icon_key, ti.custom_icon_id,
  ti.planning_visibility
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;

-- +goose Down

CREATE TABLE "item_categories" (
  "name" varchar PRIMARY KEY,
  "sort_order" integer NOT NULL
);

INSERT INTO "item_categories" ("name", "sort_order") VALUES
  ('Household', 0),
  ('Health & care', 1),
  ('Digital', 2),
  ('Home & tech', 3),
  ('Finance', 4),
  ('Transport', 5);

ALTER TABLE "tracked_items" ADD COLUMN "category" varchar;

-- Back to one category per item: the oldest tag that is still a valid
-- category name, else Household. Tags with other names have no equivalent.
UPDATE "tracked_items" ti SET "category" = COALESCE((
  SELECT t.name
  FROM "item_tags" it
  JOIN "tags" t ON t.id = it.tag_id
  JOIN "item_categories" ic ON ic.name = t.name
  WHERE it.item_id = ti.id
  ORDER BY t.created_at
  LIMIT 1
), 'Household');

ALTER TABLE "tracked_items" ALTER COLUMN "category" SET NOT NULL;
ALTER TABLE "tracked_items" ADD CONSTRAINT "tracked_items_category_fkey" FOREIGN KEY ("category") REFERENCES "item_categories"("name");

DROP VIEW "tracked_items_full";
CREATE VIEW "tracked_items_full" AS
SELECT
  ti.id, ti.user_id, ti.name, ti.type, ti.category, ti.page, ti.price, ti.series_id, ti.created_at,
  cs.interval_days AS cadence_interval_days,
  cs.last_logged AS cadence_last_logged,
  cs.predicted_next AS cadence_predicted_next,
  sp.interval_min_days,
  sp.interval_max_days,
  sp.last_logged AS stock_last_logged,
  sp.predicted_next AS stock_predicted_next,
  ti.binding_kind, ti.binding_category, ti.binding_merchant_id, ti.binding_keyword,
  ti.icon_key, ti.custom_icon_id,
  ti.planning_visibility
FROM tracked_items ti
LEFT JOIN item_cadence_schedules cs ON cs.item_id = ti.id
LEFT JOIN item_stock_profiles sp ON sp.item_id = ti.id;

DROP TABLE "item_tags";
DROP TABLE "tags";
ALTER TABLE "tracked_items" DROP CONSTRAINT "tracked_items_id_user_id_key";
