-- +goose Up

-- Backstops for the rules server/emailaddr and server/user/credentials.go
-- enforce: one canonical email form, and names that fit the UI.
ALTER TABLE "users"
  ADD CONSTRAINT "users_email_check"
    CHECK ("email" = lower(btrim("email")) AND char_length("email") <= 254 AND "email" LIKE '%_@_%'),
  ADD CONSTRAINT "users_first_name_check"
    CHECK (char_length("first_name") BETWEEN 1 AND 100 AND "first_name" = btrim("first_name")),
  ADD CONSTRAINT "users_last_name_check"
    CHECK (char_length("last_name") <= 100 AND "last_name" = btrim("last_name"));

ALTER TABLE "waitlist_emails"
  ADD CONSTRAINT "waitlist_emails_email_check"
    CHECK ("email" = lower(btrim("email")) AND char_length("email") <= 254 AND "email" LIKE '%_@_%');

-- +goose Down

ALTER TABLE "waitlist_emails" DROP CONSTRAINT "waitlist_emails_email_check";
ALTER TABLE "users"
  DROP CONSTRAINT "users_last_name_check",
  DROP CONSTRAINT "users_first_name_check",
  DROP CONSTRAINT "users_email_check";
