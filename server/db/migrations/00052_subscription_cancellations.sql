-- +goose Up

-- A subscription the user cancelled with its provider. Relorum can't cancel
-- anything; a row records that they did, so the item stops expecting charges
-- after paid_until. Resubscribing closes the row instead of deleting it, so
-- one item keeps its whole history across breaks. The item's state (active,
-- ending, inactive) is derived from the open row and today, never stored.
--
-- (item_id, item_type) references (id, type) so only a subscription can
-- carry a cancellation; other types are deleted when they're done.
ALTER TABLE "tracked_items" ADD CONSTRAINT "tracked_items_id_type_key" UNIQUE ("id", "type");

CREATE TABLE "subscription_cancellations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "item_id" uuid NOT NULL,
  "item_type" varchar NOT NULL DEFAULT 'subscription' CHECK ("item_type" = 'subscription'),
  "cancelled_on" date NOT NULL,
  "paid_until" date NOT NULL,
  "notes" varchar CHECK ("notes" IS NULL OR char_length("notes") BETWEEN 1 AND 500),
  "resubscribed_on" date CHECK ("resubscribed_on" IS NULL OR "resubscribed_on" >= "cancelled_on"),
  "created_at" timestamp NOT NULL DEFAULT now(),
  FOREIGN KEY ("item_id", "item_type") REFERENCES "tracked_items" ("id", "type") ON DELETE CASCADE
);

-- At most one cancellation in effect per item.
CREATE UNIQUE INDEX "subscription_cancellations_open_idx" ON "subscription_cancellations" ("item_id") WHERE "resubscribed_on" IS NULL;
CREATE INDEX "subscription_cancellations_item_idx" ON "subscription_cancellations" ("item_id", "cancelled_on" DESC);

-- +goose Down

DROP TABLE "subscription_cancellations";
ALTER TABLE "tracked_items" DROP CONSTRAINT "tracked_items_id_type_key";
