-- +goose Up

-- A sync now belongs to one bank connection: each bank has its own running
-- run, its own cooldown (PSD2 limits are per consent) and its own "last
-- synced". NULL only on runs from before this, which covered every bank;
-- they still count toward each of that user's banks' cooldowns.
ALTER TABLE "bank_sync_runs"
  ADD COLUMN "connection_id" uuid REFERENCES "bank_connections"("id") ON DELETE CASCADE;

DROP INDEX "bank_sync_runs_one_running_idx";
-- Interrupted runs are failed on startup (FailInterruptedSyncRuns), so no
-- legacy NULL run can still be running here.
CREATE UNIQUE INDEX "bank_sync_runs_one_running_idx"
  ON "bank_sync_runs" ("connection_id") WHERE "status" = 'running';
CREATE INDEX "bank_sync_runs_connection_started_idx"
  ON "bank_sync_runs" ("connection_id", "started_at" DESC);

-- +goose Down

DROP INDEX "bank_sync_runs_connection_started_idx";
DROP INDEX "bank_sync_runs_one_running_idx";
DELETE FROM "bank_sync_runs" WHERE "status" = 'running';
CREATE UNIQUE INDEX "bank_sync_runs_one_running_idx" ON "bank_sync_runs" ("user_id") WHERE "status" = 'running';
ALTER TABLE "bank_sync_runs" DROP COLUMN "connection_id";
