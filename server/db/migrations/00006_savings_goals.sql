-- +goose Up

-- One-to-many: a user can have any number of named savings goals (iPhone,
-- car, an untitled-in-spirit "Reserve", ...), each accruing independently
-- on its own schedule. A flat, always-reserved "pillow" used to be a
-- separate type but was always a degenerate case of a goal whose target
-- equals its own monthly step (reaches its cap in month 1 and holds there
-- forever) - not modeled as a distinct type here.
CREATE TABLE "savings_goals" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "name" varchar NOT NULL,
  "value" numeric(12,2) NOT NULL,
  "target" numeric(12,2),
  "started_at" timestamp,
  "extra_contributions" numeric(12,2) NOT NULL DEFAULT 0,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX "savings_goals_user_id_idx" ON "savings_goals" ("user_id");

-- +goose Down
DROP TABLE "savings_goals";
