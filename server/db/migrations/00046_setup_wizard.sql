-- +goose Up

-- NULL until the person finishes or skips the setup wizard (/setup). Every
-- account that predates the wizard counts as set up already.
ALTER TABLE "users" ADD COLUMN "setup_completed_at" timestamptz;
UPDATE "users" SET "setup_completed_at" = now();

-- Where the bank callback sends the browser back - Settings or the wizard.
-- NULL means Settings' bank page.
ALTER TABLE "bank_auth_requests" ADD COLUMN "return_to" varchar;

-- +goose Down

ALTER TABLE "bank_auth_requests" DROP COLUMN "return_to";
ALTER TABLE "users" DROP COLUMN "setup_completed_at";
