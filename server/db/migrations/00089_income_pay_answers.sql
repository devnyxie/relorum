-- +goose Up

-- What the user said about a credit that came off schedule: that income's
-- pay (sent early, or by a renamed payer), or extra (a 13th salary, a
-- bonus). Flexible can't tell these apart on its own; without an answer it
-- takes the cautious reading (server/flexible/paydays.go).
CREATE TABLE "income_pay_answers" (
  "transaction_id" uuid PRIMARY KEY REFERENCES "transactions" ("id") ON DELETE CASCADE,
  "income_source_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "is_pay" boolean NOT NULL,
  "answered_at" timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY ("income_source_id", "user_id") REFERENCES "income_sources" ("id", "user_id") ON DELETE CASCADE
);
CREATE INDEX "income_pay_answers_source_idx" ON "income_pay_answers" ("income_source_id");

-- +goose Down

DROP TABLE "income_pay_answers";
