-- +goose Up

-- A profile picture: at most one per user, a square PNG small enough to
-- serve straight from the database.
CREATE TABLE "user_avatars" (
  "user_id" uuid PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
  "png" bytea NOT NULL CHECK (octet_length("png") <= 524288),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE "user_avatars";
