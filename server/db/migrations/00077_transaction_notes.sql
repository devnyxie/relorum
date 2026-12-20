-- +goose Up
-- The user's own words on a transaction ("running shoes + socks"). Its own
-- table, so bank sync and recategorizing, which rewrite transactions, can
-- never touch it; no row means no note.
CREATE TABLE "transaction_notes" (
  "transaction_id" uuid PRIMARY KEY REFERENCES "transactions" ("id") ON DELETE CASCADE,
  "body" text NOT NULL CHECK (char_length("body") BETWEEN 1 AND 1000 AND "body" = btrim("body")),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE "transaction_notes";
