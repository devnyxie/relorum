-- +goose Up

ALTER TABLE "users" ADD COLUMN "password_hash" varchar;

ALTER TABLE "users" ADD CONSTRAINT "users_username_unique" UNIQUE ("username");
ALTER TABLE "users" ADD CONSTRAINT "users_email_unique" UNIQUE ("email");

-- token_hash is sha256(raw session token); the cookie carries the raw
-- token, never the hash - so a read-only DB leak (e.g. a backup) doesn't
-- hand over live bearer credentials directly.
CREATE TABLE "sessions" (
  "token_hash" varchar PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL,
  "created_at" timestamp NOT NULL,
  "expires_at" timestamp NOT NULL
);

CREATE INDEX "sessions_user_id_idx" ON "sessions" ("user_id");

ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE;

-- +goose Down
ALTER TABLE "sessions" DROP CONSTRAINT "sessions_user";
DROP TABLE "sessions";
ALTER TABLE "users" DROP CONSTRAINT "users_email_unique";
ALTER TABLE "users" DROP CONSTRAINT "users_username_unique";
ALTER TABLE "users" DROP COLUMN "password_hash";
