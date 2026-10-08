-- +goose Up

-- The release whose notes the user last dismissed; NULL until they first do.
ALTER TABLE "users" ADD COLUMN "last_seen_version" text
  CHECK ("last_seen_version" ~ '^[0-9]+\.[0-9]+\.[0-9]+$');

-- +goose Down
ALTER TABLE "users" DROP COLUMN "last_seen_version";
