-- +goose Up

-- A tracked item's picture, at most one: the same shape and rules as
-- wish_photos (see 00082). Server code for both is in server/photos.
CREATE TABLE "item_photos" (
  "item_id" uuid PRIMARY KEY REFERENCES "tracked_items" ("id") ON DELETE CASCADE,
  "width" integer NOT NULL CHECK ("width" > 0),
  "height" integer NOT NULL CHECK ("height" > 0),
  "tint" char(7) NOT NULL CHECK ("tint" ~ '^#[0-9a-f]{6}$'),
  "plain" boolean NOT NULL,
  "full_jpeg" bytea NOT NULL,
  "small_jpeg" bytea NOT NULL,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE "item_photos";
