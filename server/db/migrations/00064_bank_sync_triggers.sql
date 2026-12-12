-- +goose Up

-- Why a sync ran. Banks treat reads differently depending on whether the
-- account holder is there: under PSD2 an unattended read ('scheduled') is
-- capped at four a day per account, a read the person asked for is not.
CREATE TYPE "bank_sync_trigger" AS ENUM ('connect', 'manual', 'app_open', 'scheduled');
ALTER TABLE "bank_sync_runs" ADD COLUMN "trigger" "bank_sync_trigger" NOT NULL DEFAULT 'manual';
ALTER TABLE "bank_sync_runs" ALTER COLUMN "trigger" DROP DEFAULT;

-- +goose Down

ALTER TABLE "bank_sync_runs" DROP COLUMN "trigger";
DROP TYPE "bank_sync_trigger";
