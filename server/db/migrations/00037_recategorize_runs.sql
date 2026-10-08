-- +goose Up

-- A re-categorize pass runs in the background (it can outlast any proxy's
-- request timeout); the client polls its row for progress.
CREATE TYPE "recategorize_status" AS ENUM ('running', 'succeeded', 'failed');

CREATE TABLE "recategorize_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "status" "recategorize_status" NOT NULL DEFAULT 'running',
  "total" integer NOT NULL DEFAULT 0 CHECK ("total" >= 0),
  "processed" integer NOT NULL DEFAULT 0 CHECK ("processed" >= 0 AND "processed" <= "total"),
  "changed" integer NOT NULL DEFAULT 0 CHECK ("changed" >= 0),
  "started_at" timestamptz NOT NULL DEFAULT now(),
  "finished_at" timestamptz,
  CHECK (("status" = 'running') = ("finished_at" IS NULL))
);

CREATE UNIQUE INDEX "recategorize_runs_one_running_idx" ON "recategorize_runs" ("user_id") WHERE "status" = 'running';

-- +goose Down
DROP TABLE "recategorize_runs";
DROP TYPE "recategorize_status";
