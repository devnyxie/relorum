-- +goose Up
-- CREATE TYPE "item_events_type" AS ENUM (
--   'purchase',
--   'replace',
--   'refill',
--   'renewal'
-- );

CREATE TABLE "users" (
  "id" uuid PRIMARY KEY NOT NULL,
  "username" varchar NOT NULL,
  "email" varchar NOT NULL,
  "name" varchar NOT NULL,
  "created_at" timestamp
);

CREATE TABLE "waitlist_emails" (
  "id" uuid PRIMARY KEY NOT NULL,
  "email" varchar NOT NULL UNIQUE,
  "created_at" timestamp NOT NULL
);

-- CREATE TABLE "groups" (
--   "id" varchar PRIMARY KEY,
--   "label" varchar NOT NULL,
--   "color" varchar NOT NULL
-- );

-- CREATE TABLE "categories" (
--   "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
--   "group_id" varchar NOT NULL,
--   "name" varchar NOT NULL,
--   "icon" varchar NOT NULL
-- );

-- CREATE TABLE "catalog_products" (
--   "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
--   "title" varchar NOT NULL,
--   "brand" varchar NOT NULL,
--   "upc" varchar UNIQUE,
--   "source_url" varchar UNIQUE,
--   "scraped_image_url" varchar,
--   "scraped_price_hint" numeric(10,2),
--   "created_at" timestamp
-- );

-- CREATE TABLE "catalog_product_stats" (
--   "catalog_product_id" uuid PRIMARY KEY,
--   "avg_interval_days" integer,
--   "last_computed_at" timestamp
-- );

-- CREATE TABLE "item_stats" (
--   "item_id" uuid PRIMARY KEY,
--   "avg_interval_days" integer,
--   "sample_size" integer,
--   "last_computed_at" timestamp
-- );

-- CREATE TABLE "tracked_items" (
--   "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
--   "user_id" uuid NOT NULL,
--   "category_id" uuid NOT NULL,
--   "catalog_product_id" uuid,
--   "custom_title" varchar,
--   "custom_image_url" varchar,
--   "contributes_to_stats" bool NOT NULL DEFAULT true,
--   "created_at" timestamp
-- );

-- CREATE TABLE "item_events" (
--   "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
--   "item_id" uuid,
--   "occurred_at" timestamp,
--   "event_type" item_events_type,
--   "price" numeric(10,2),
--   "notes" text
-- );

-- ALTER TABLE "categories" ADD CONSTRAINT "categories_group" FOREIGN KEY ("group_id") REFERENCES "groups" ("id") DEFERRABLE INITIALLY IMMEDIATE;

-- ALTER TABLE "catalog_product_stats" ADD CONSTRAINT "catalogues_computed_stats" FOREIGN KEY ("catalog_product_id") REFERENCES "catalog_products" ("id") DEFERRABLE INITIALLY IMMEDIATE;

-- ALTER TABLE "item_stats" ADD CONSTRAINT "item_item_stats" FOREIGN KEY ("item_id") REFERENCES "tracked_items" ("id") DEFERRABLE INITIALLY IMMEDIATE;

-- ALTER TABLE "tracked_items" ADD CONSTRAINT "users_tracked_items" FOREIGN KEY ("user_id") REFERENCES "users" ("id") DEFERRABLE INITIALLY IMMEDIATE;

-- ALTER TABLE "tracked_items" ADD CONSTRAINT "category_tracked_items" FOREIGN KEY ("category_id") REFERENCES "categories" ("id") DEFERRABLE INITIALLY IMMEDIATE;

-- ALTER TABLE "tracked_items" ADD CONSTRAINT "catalog_tracked_items" FOREIGN KEY ("catalog_product_id") REFERENCES "catalog_products" ("id") DEFERRABLE INITIALLY IMMEDIATE;

-- ALTER TABLE "item_events" ADD CONSTRAINT "item_item_events" FOREIGN KEY ("item_id") REFERENCES "tracked_items" ("id") DEFERRABLE INITIALLY IMMEDIATE;

-- +goose Down
-- DROP TABLE "item_events";
-- DROP TABLE "item_stats";
-- DROP TABLE "tracked_items";
-- DROP TABLE "catalog_product_stats";
-- DROP TABLE "catalog_products";
-- DROP TABLE "categories";
-- DROP TABLE "groups";
-- DROP TABLE "waitlist_emails";
-- DROP TABLE "users";
-- DROP TYPE "item_events_type";

