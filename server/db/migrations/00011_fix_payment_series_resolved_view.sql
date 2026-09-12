-- +goose Up

-- payment_series_resolved (00005_bank_sync.sql) is a `SELECT ps.*, ...`
-- view - Postgres FREEZES a view's output column list at CREATE VIEW time
-- and never re-expands `*` when the underlying table later gains a column.
-- 00010_merchants.sql's `ALTER TABLE payment_series ADD COLUMN
-- merchant_id` therefore never reached this view, and every query
-- selecting ps.merchant_id from it (GetLinkablePaymentSeries) started
-- failing with "column ps.merchant_id does not exist" - silently, since
-- the frontend pickers treat a failed fetch the same as an empty list.
-- The only fix for a `SELECT *` view picking up a new base-table column is
-- to drop and recreate it; any future column added to payment_series will
-- need the same treatment here, not just an ALTER TABLE.
DROP VIEW "payment_series_resolved";

CREATE VIEW "payment_series_resolved" AS
SELECT
  ps.*,
  COALESCE(NULLIF(ps.clean_name, ''), rep.display_name) AS resolved_name,
  COALESCE(NULLIF(ps.category, ''), rep.category) AS resolved_category
FROM payment_series ps
LEFT JOIN LATERAL (
  SELECT COALESCE(NULLIF(t.clean_merchant_name, ''), t.counterparty_name, '') AS display_name, t.category
  FROM bank_transactions t
  WHERE t.series_id = ps.id
  ORDER BY t.booking_date DESC NULLS LAST
  LIMIT 1
) rep ON true;

-- +goose Down

-- Explicit column list (not ps.*) matching payment_series' shape BEFORE
-- 00010_merchants.sql added merchant_id - at this point in a `goose down`
-- sequence that column still exists (00010's own Down hasn't run yet), so
-- ps.* here would still include it. Dropping the view's dependency on
-- merchant_id first is also what lets 00010's Down succeed: Postgres
-- refuses to ALTER TABLE ... DROP COLUMN while a view still references it.
DROP VIEW "payment_series_resolved";

CREATE VIEW "payment_series_resolved" AS
SELECT
  ps.id, ps.user_id, ps.fingerprint, ps.direction, ps.currency, ps.amount_mean, ps.amount_stddev,
  ps.occurrence_count, ps.first_seen, ps.last_seen, ps.avg_interval_days, ps.confidence, ps.status,
  ps.category, ps.clean_name, ps.representative_creditor_iban, ps.created_at, ps.updated_at,
  COALESCE(NULLIF(ps.clean_name, ''), rep.display_name) AS resolved_name,
  COALESCE(NULLIF(ps.category, ''), rep.category) AS resolved_category
FROM payment_series ps
LEFT JOIN LATERAL (
  SELECT COALESCE(NULLIF(t.clean_merchant_name, ''), t.counterparty_name, '') AS display_name, t.category
  FROM bank_transactions t
  WHERE t.series_id = ps.id
  ORDER BY t.booking_date DESC NULLS LAST
  LIMIT 1
) rep ON true;
