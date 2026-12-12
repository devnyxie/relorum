-- +goose Up

-- A self-hosted instance has one owner, who runs it and invites everyone
-- else. Replaces the ADMIN_EMAIL and INVITE_CODE env vars.
CREATE TYPE "user_role" AS ENUM ('owner', 'member');
ALTER TABLE "users" ADD COLUMN "role" "user_role" NOT NULL DEFAULT 'member';
CREATE UNIQUE INDEX "users_one_owner" ON "users" ("role") WHERE "role" = 'owner';

-- The longest-standing account runs an existing instance; `relorum
-- set-owner <email>` hands it to someone else.
UPDATE "users" SET "role" = 'owner'
WHERE "id" = (SELECT "id" FROM "users" ORDER BY "created_at", "id" LIMIT 1);

-- One link the owner hands to one person. Only the token's hash is kept;
-- the link is shown once, when it's made.
CREATE TABLE "invites" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "token_hash" bytea NOT NULL UNIQUE,
  "created_by" uuid NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "note" varchar(80),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "expires_at" timestamptz NOT NULL,
  "accepted_by" uuid UNIQUE REFERENCES "users" ("id") ON DELETE SET NULL,
  "accepted_at" timestamptz,
  "revoked_at" timestamptz,
  CONSTRAINT "invites_accepted_has_time" CHECK ("accepted_by" IS NULL OR "accepted_at" IS NOT NULL),
  CONSTRAINT "invites_expiry_after_creation" CHECK ("expires_at" > "created_at")
);

DROP TABLE "waitlist_emails";

ALTER TABLE "oauth_login_requests" RENAME COLUMN "invite_code" TO "invite";

-- Nothing ever showed it; accounts are known by their email.
ALTER TABLE "users" DROP COLUMN "username";

-- +goose Down

ALTER TABLE "users" ADD COLUMN "username" varchar;
UPDATE "users" SET "username" = "id"::text;
ALTER TABLE "users" ALTER COLUMN "username" SET NOT NULL;
ALTER TABLE "users" ADD CONSTRAINT "users_username_key" UNIQUE ("username");
ALTER TABLE "oauth_login_requests" RENAME COLUMN "invite" TO "invite_code";

CREATE TABLE "waitlist_emails" (
  "id" uuid PRIMARY KEY NOT NULL,
  "email" varchar NOT NULL UNIQUE CONSTRAINT "waitlist_emails_email_check"
    CHECK ("email" = lower(btrim("email")) AND char_length("email") <= 254 AND "email" LIKE '%_@_%'),
  "created_at" timestamp NOT NULL
);
DROP TABLE "invites";
DROP INDEX "users_one_owner";
ALTER TABLE "users" DROP COLUMN "role";
DROP TYPE "user_role";
