-- +goose Up

-- Temporary dev aid: captures the exact raw JSON Enable Banking last sent
-- back for a given call ("session" from POST /sessions, "transactions"
-- from the first page of GET /accounts/{uid}/transactions), downloadable
-- from Settings > Development. One row per kind, overwritten each time -
-- not an audit log, just "what did the API actually just send us."
CREATE TABLE "bank_debug_responses" (
  "kind" varchar PRIMARY KEY NOT NULL,
  "body" jsonb NOT NULL,
  "created_at" timestamp NOT NULL
);

-- +goose Down
DROP TABLE "bank_debug_responses";
