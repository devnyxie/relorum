-- +goose Up

-- A bought wish no longer becomes a tracked item.
ALTER TABLE "wish_outcomes" DROP CONSTRAINT "wish_outcomes_check";
ALTER TABLE "wish_outcomes" DROP COLUMN "item_id";
ALTER TABLE "wish_outcomes" ADD CONSTRAINT "wish_outcomes_check" CHECK ("kind" = 'bought' OR "transaction_id" IS NULL);

-- +goose Down
ALTER TABLE "wish_outcomes" DROP CONSTRAINT "wish_outcomes_check";
ALTER TABLE "wish_outcomes" ADD COLUMN "item_id" uuid UNIQUE;
ALTER TABLE "wish_outcomes" ADD CONSTRAINT "wish_outcomes_item_id_user_id_fkey"
  FOREIGN KEY ("item_id", "user_id") REFERENCES "tracked_items" ("id", "user_id") ON DELETE SET NULL ("item_id");
ALTER TABLE "wish_outcomes" ADD CONSTRAINT "wish_outcomes_check" CHECK ("kind" = 'bought' OR ("transaction_id" IS NULL AND "item_id" IS NULL));
