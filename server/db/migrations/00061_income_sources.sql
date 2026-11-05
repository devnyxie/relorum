-- +goose Up

-- What the user told us about their income: when each source pays, and
-- which recurring payments are it. Flexible projects to the next payday
-- from this (server/flexible); which credits count as pay is derived per
-- request (flexible.ClaimPay), never stored - banks rename payers, so the
-- same salary keeps arriving in new series.
CREATE TABLE "income_sources" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "name" varchar(60) NOT NULL CHECK (char_length("name") BETWEEN 1 AND 60 AND "name" = btrim("name")),
  "schedule" varchar NOT NULL CHECK ("schedule" IN ('monthly', 'last_working_day', 'every_days', 'irregular')),
  "day_of_month" smallint CHECK ("day_of_month" BETWEEN 1 AND 31),
  "every_days" smallint CHECK ("every_days" BETWEEN 1 AND 366),
  "anchor_date" date,
  "weekend_rule" varchar NOT NULL DEFAULT 'stays'
    CHECK ("weekend_rule" IN ('stays', 'friday_before', 'monday_after')),
  "created_at" timestamp NOT NULL DEFAULT now(),
  UNIQUE ("id", "user_id"),
  CHECK (("schedule" = 'monthly' AND "day_of_month" IS NOT NULL AND "every_days" IS NULL AND "anchor_date" IS NULL)
      OR ("schedule" = 'every_days' AND "every_days" IS NOT NULL AND "anchor_date" IS NOT NULL AND "day_of_month" IS NULL)
      OR ("schedule" IN ('last_working_day', 'irregular') AND "day_of_month" IS NULL AND "every_days" IS NULL AND "anchor_date" IS NULL))
);
CREATE INDEX "income_sources_user_idx" ON "income_sources" ("user_id");

-- Lets a link prove the series and the income belong to the same user.
ALTER TABLE "payment_series" ADD CONSTRAINT "payment_series_id_user_key" UNIQUE ("id", "user_id");

-- A recurring payment is at most one income.
CREATE TABLE "income_source_series" (
  "income_source_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "series_id" uuid NOT NULL PRIMARY KEY,
  FOREIGN KEY ("income_source_id", "user_id") REFERENCES "income_sources" ("id", "user_id") ON DELETE CASCADE,
  FOREIGN KEY ("series_id", "user_id") REFERENCES "payment_series" ("id", "user_id") ON DELETE CASCADE
);
CREATE INDEX "income_source_series_source_idx" ON "income_source_series" ("income_source_id");

-- +goose Down

DROP TABLE "income_source_series";
ALTER TABLE "payment_series" DROP CONSTRAINT "payment_series_id_user_key";
DROP TABLE "income_sources";
