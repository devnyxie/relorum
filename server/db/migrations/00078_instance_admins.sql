-- +goose Up
-- Admins help the owner run the instance; only the owner makes them.
ALTER TYPE "user_role" ADD VALUE 'admin' AFTER 'owner';

-- +goose Down
UPDATE "users" SET "role" = 'member' WHERE "role"::text = 'admin';
DROP INDEX "users_one_owner";
ALTER TYPE "user_role" RENAME TO "user_role_old";
CREATE TYPE "user_role" AS ENUM ('owner', 'member');
ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "users" ALTER COLUMN "role" TYPE "user_role" USING "role"::text::"user_role";
ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'member';
DROP TYPE "user_role_old";
CREATE UNIQUE INDEX "users_one_owner" ON "users" ("role") WHERE "role" = 'owner';
