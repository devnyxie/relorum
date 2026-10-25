-- +goose Up

-- A series' status is the user's decision only. Whether it's worth
-- suggesting is derived live from its charges (payments.Suggestions), the
-- same rule the add-item flow uses - a stored 'suggested' went stale as
-- charges and the rule changed, and the feed offered payments "Track as
-- item" then refused.
ALTER TABLE "payment_series" DROP CONSTRAINT "payment_series_status_check";
UPDATE "payment_series" SET "status" = 'open' WHERE "status" IN ('pending', 'suggested');
ALTER TABLE "payment_series" ALTER COLUMN "status" SET DEFAULT 'open';
ALTER TABLE "payment_series" ADD CONSTRAINT "payment_series_status_check"
  CHECK ("status" IN ('open', 'dismissed', 'categorized', 'tracked'));

-- +goose Down

ALTER TABLE "payment_series" DROP CONSTRAINT "payment_series_status_check";
UPDATE "payment_series" SET "status" = 'pending' WHERE "status" = 'open';
ALTER TABLE "payment_series" ALTER COLUMN "status" SET DEFAULT 'pending';
ALTER TABLE "payment_series" ADD CONSTRAINT "payment_series_status_check"
  CHECK ("status" IN ('pending', 'suggested', 'dismissed', 'categorized', 'tracked'));
