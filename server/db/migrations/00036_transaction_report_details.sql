-- +goose Up

-- What the reporter says is wrong and what it should be, next to the
-- existing snapshot of what the app showed.
CREATE TYPE "transaction_report_reason" AS ENUM ('wrong_merchant', 'wrong_category', 'not_a_merchant', 'other');

ALTER TABLE "transaction_reports"
  ADD COLUMN "reason" "transaction_report_reason" NOT NULL DEFAULT 'other',
  ADD COLUMN "note" varchar(500),
  ADD COLUMN "suggested_title" varchar(120),
  ADD COLUMN "suggested_category" varchar REFERENCES "expense_categories"("name") ON UPDATE CASCADE;

-- +goose Down
ALTER TABLE "transaction_reports"
  DROP COLUMN "suggested_category",
  DROP COLUMN "suggested_title",
  DROP COLUMN "note",
  DROP COLUMN "reason";

DROP TYPE "transaction_report_reason";
