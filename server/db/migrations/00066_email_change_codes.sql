-- +goose Up

-- A code can confirm a new address for an existing account. The row keeps
-- the address it was sent to, so entering the code proves that address and
-- nothing else; other purposes go to the account's own email.
ALTER TABLE "email_codes" DROP CONSTRAINT "email_codes_purpose_check";
ALTER TABLE "email_codes"
  ADD CONSTRAINT "email_codes_purpose_check"
    CHECK ("purpose" IN ('verify_email', 'reset_password', 'change_email')),
  ADD COLUMN "email" varchar,
  ADD CONSTRAINT "email_codes_email_check"
    CHECK (("purpose" = 'change_email') = ("email" IS NOT NULL));

-- +goose Down
DELETE FROM "email_codes" WHERE "purpose" = 'change_email';
ALTER TABLE "email_codes" DROP CONSTRAINT "email_codes_email_check", DROP COLUMN "email";
ALTER TABLE "email_codes" DROP CONSTRAINT "email_codes_purpose_check";
ALTER TABLE "email_codes"
  ADD CONSTRAINT "email_codes_purpose_check" CHECK ("purpose" IN ('verify_email', 'reset_password'));
