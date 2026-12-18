-- +goose Up

-- Recurring payments the user said aren't their pay ("Not this one"), so
-- they stop being suggested. They can still be linked to an income by hand,
-- which clears the dismissal.
CREATE TABLE "income_suggestion_dismissals" (
  "user_id" uuid NOT NULL,
  "series_id" uuid NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id", "series_id"),
  FOREIGN KEY ("series_id", "user_id") REFERENCES "payment_series" ("id", "user_id") ON DELETE CASCADE
);

-- +goose Down

DROP TABLE "income_suggestion_dismissals";
