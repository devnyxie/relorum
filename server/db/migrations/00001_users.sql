-- +goose Up

-- Core identity: one row per signed-up user. username has no user-facing
-- purpose (derived from email at signup, see server/auth.go) but is kept
-- NOT NULL/UNIQUE for historical reasons - session auth is entirely
-- email+password based.
CREATE TABLE "users" (
  "id" uuid PRIMARY KEY NOT NULL,
  "username" varchar NOT NULL UNIQUE,
  "email" varchar NOT NULL UNIQUE,
  "name" varchar NOT NULL,
  "password_hash" varchar,
  -- Poland is this app's only real market right now (bank sync search is
  -- Poland-only, see components/jinsei/settings-app.tsx) - real defaults
  -- are more useful than leaving new users in a genuine "unknown" state
  -- every reader would otherwise have to special-case.
  "currency" varchar NOT NULL DEFAULT 'PLN',
  "country" varchar NOT NULL DEFAULT 'PL',
  -- Opt-in telemetry: whether a manual category correction (see
  -- category_corrections below) also gets recorded for future review.
  "share_categorization_corrections" boolean NOT NULL DEFAULT true,
  -- Per-user throttle for POST /bank/sync, distinct from
  -- bank_accounts.last_synced_at (which drives the incremental per-account
  -- fetch window) - see server/bank.go's syncCooldown.
  "bank_sync_last_triggered_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now()
);

-- token_hash is sha256(raw session token); the cookie carries the raw
-- token, never the hash - so a read-only DB leak (e.g. a backup) doesn't
-- hand over live bearer credentials directly.
CREATE TABLE "sessions" (
  "token_hash" varchar PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "created_at" timestamp NOT NULL,
  "expires_at" timestamp NOT NULL
);

CREATE INDEX "sessions_user_id_idx" ON "sessions" ("user_id");

CREATE TABLE "waitlist_emails" (
  "id" uuid PRIMARY KEY NOT NULL,
  "email" varchar NOT NULL UNIQUE,
  "created_at" timestamp NOT NULL
);

-- Generic trigger used by any table below that needs updated_at maintained
-- automatically instead of every UPDATE statement remembering to bump it.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION IF EXISTS set_updated_at();
DROP TABLE "waitlist_emails";
DROP TABLE "sessions";
DROP TABLE "users";
