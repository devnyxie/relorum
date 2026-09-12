-- +goose Up

-- One row per (provider, external account) a user has linked - not a
-- google_id column on users, because supporting more than one provider
-- (Google and GitHub, see server/oauth) would otherwise mean a second
-- nullable id column plus duplicated uniqueness logic. A user can also
-- end up with zero rows here (password-only account) or several (Google
-- + GitHub both linked to the same user).
CREATE TABLE "oauth_accounts" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "provider" varchar NOT NULL,
  "provider_subject" varchar NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  UNIQUE ("provider", "provider_subject")
);

CREATE INDEX "oauth_accounts_user_id_idx" ON "oauth_accounts" ("user_id");

-- Short-lived state for the redirect round-trip to the provider and back,
-- mirroring bank_auth_requests: state is generated at /auth/{provider}/start
-- and consumed (read + deleted) once at /auth/{provider}/callback. Carries
-- `flow` and `invite_code` across the redirect since the callback has no
-- other way to know which page/intent started it - flow is what decides
-- whether the callback is allowed to create a brand new account rather
-- than only linking/logging in to an existing one.
CREATE TABLE "oauth_login_requests" (
  "state" uuid PRIMARY KEY NOT NULL,
  "provider" varchar NOT NULL,
  "flow" varchar NOT NULL,
  "invite_code" varchar,
  "created_at" timestamp NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE "oauth_login_requests";
DROP TABLE "oauth_accounts";
