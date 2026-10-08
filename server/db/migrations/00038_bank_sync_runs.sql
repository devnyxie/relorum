-- +goose Up

-- A bank sync runs in the background and the client polls its row, so a
-- sync started by the connect callback and one the user clicks are the same
-- single run. Its start time is also what the daily cooldown counts from.
CREATE TYPE "bank_sync_status" AS ENUM ('running', 'succeeded', 'failed');
CREATE TYPE "bank_sync_failure" AS ENUM ('rate_limited', 'bank_unreachable', 'internal');

CREATE TABLE "bank_sync_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "status" "bank_sync_status" NOT NULL DEFAULT 'running',
  "failure" "bank_sync_failure",
  "new_transactions" integer NOT NULL DEFAULT 0 CHECK ("new_transactions" >= 0),
  "recategorized" integer NOT NULL DEFAULT 0 CHECK ("recategorized" >= 0),
  "started_at" timestamptz NOT NULL DEFAULT now(),
  "finished_at" timestamptz,
  CHECK (("status" = 'running') = ("finished_at" IS NULL)),
  CHECK (("status" = 'failed') = ("failure" IS NOT NULL))
);

CREATE UNIQUE INDEX "bank_sync_runs_one_running_idx" ON "bank_sync_runs" ("user_id") WHERE "status" = 'running';
CREATE INDEX "bank_sync_runs_user_started_idx" ON "bank_sync_runs" ("user_id", "started_at" DESC);

-- The last triggered sync carries over as a finished run, keeping cooldowns.
INSERT INTO "bank_sync_runs" ("user_id", "status", "started_at", "finished_at")
SELECT "id", 'succeeded', "bank_sync_last_triggered_at", "bank_sync_last_triggered_at"
FROM "users" WHERE "bank_sync_last_triggered_at" IS NOT NULL;

ALTER TABLE "users" DROP COLUMN "bank_sync_last_triggered_at";

-- +goose Down
ALTER TABLE "users" ADD COLUMN "bank_sync_last_triggered_at" timestamp;
UPDATE "users" u SET "bank_sync_last_triggered_at" = r."started_at"
FROM (SELECT "user_id", max("started_at") AS "started_at" FROM "bank_sync_runs" GROUP BY "user_id") r
WHERE r."user_id" = u."id";
DROP TABLE "bank_sync_runs";
DROP TYPE "bank_sync_failure";
DROP TYPE "bank_sync_status";
