-- +goose Up

-- A wish's picture, at most one. Kept at two sizes: full for its sheet,
-- small for rows and the gallery. Width, height, tint and plain are
-- measured on upload (server/images/photo.go) so the page can lay the
-- picture out and colour its frame before it loads.
CREATE TABLE "wish_photos" (
  "wish_id" uuid PRIMARY KEY REFERENCES "wishes" ("id") ON DELETE CASCADE,
  "width" integer NOT NULL CHECK ("width" > 0),
  "height" integer NOT NULL CHECK ("height" > 0),
  "tint" char(7) NOT NULL CHECK ("tint" ~ '^#[0-9a-f]{6}$'),
  "plain" boolean NOT NULL,
  "full_jpeg" bytea NOT NULL,
  "small_jpeg" bytea NOT NULL,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE "wish_photos";
