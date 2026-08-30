-- +goose Up

-- avg_interval_days/last_logged/predicted_next are denormalized (computed
-- and stored, not derived per-request) so the API can serve the exact
-- shape the frontend has always expected (see lib/jinsei.ts's Item type) -
-- keeps every calendar/dashboard/insights component untouched by this.
CREATE TABLE "tracked_items" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL,
  "name" varchar NOT NULL,
  "type" varchar NOT NULL,
  "category" varchar NOT NULL,
  "avg_interval_days" integer NOT NULL,
  "last_logged" date NOT NULL,
  "predicted_next" date NOT NULL,
  "notes" varchar,
  "created_at" timestamp NOT NULL
);

CREATE INDEX "tracked_items_user_id_idx" ON "tracked_items" ("user_id");

CREATE TABLE "item_events" (
  "id" uuid PRIMARY KEY NOT NULL,
  "item_id" uuid NOT NULL,
  "occurred_at" date NOT NULL,
  "kind" varchar NOT NULL,
  "price" numeric(12,2),
  "notes" varchar,
  "created_at" timestamp NOT NULL
);

CREATE INDEX "item_events_item_id_idx" ON "item_events" ("item_id", "occurred_at" DESC);

-- pattern is matched the same way merchant_categories.pattern is (uppercase
-- substring against counterparty_name + description) - see
-- server/categorize.go. Not scoped to a specific bank_account: a pattern
-- belongs to the item, which already belongs to a user via tracked_items.
CREATE TABLE "item_bank_links" (
  "id" uuid PRIMARY KEY NOT NULL,
  "item_id" uuid NOT NULL,
  "pattern" varchar NOT NULL,
  "clean_name" varchar,
  "created_at" timestamp NOT NULL
);

CREATE INDEX "item_bank_links_item_id_idx" ON "item_bank_links" ("item_id");

ALTER TABLE "tracked_items" ADD CONSTRAINT "tracked_items_user" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE;
ALTER TABLE "item_events" ADD CONSTRAINT "item_events_item" FOREIGN KEY ("item_id") REFERENCES "tracked_items" ("id") ON DELETE CASCADE;
ALTER TABLE "item_bank_links" ADD CONSTRAINT "item_bank_links_item" FOREIGN KEY ("item_id") REFERENCES "tracked_items" ("id") ON DELETE CASCADE;

-- +goose Down
ALTER TABLE "item_bank_links" DROP CONSTRAINT "item_bank_links_item";
ALTER TABLE "item_events" DROP CONSTRAINT "item_events_item";
ALTER TABLE "tracked_items" DROP CONSTRAINT "tracked_items_user";
DROP TABLE "item_bank_links";
DROP TABLE "item_events";
DROP TABLE "tracked_items";
