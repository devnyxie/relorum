-- +goose Up
-- Raw bank responses were kept for a developer download that let the
-- owner read any member's latest sync.
DROP TABLE "bank_debug_responses";

-- +goose Down
CREATE TABLE "bank_debug_responses" (
  "kind" varchar PRIMARY KEY NOT NULL,
  "body" jsonb NOT NULL,
  "created_at" timestamp NOT NULL
);
