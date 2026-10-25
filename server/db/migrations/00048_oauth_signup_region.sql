-- +goose Up

-- The browser's region, carried across an OAuth signup's round-trip to the
-- provider so the new account starts in the visitor's own currency, time
-- zone and country - the same as a password signup.
ALTER TABLE "oauth_login_requests"
  ADD COLUMN "currency" varchar,
  ADD COLUMN "timezone" varchar,
  ADD COLUMN "country" varchar;

-- +goose Down

ALTER TABLE "oauth_login_requests"
  DROP COLUMN "currency",
  DROP COLUMN "timezone",
  DROP COLUMN "country";
