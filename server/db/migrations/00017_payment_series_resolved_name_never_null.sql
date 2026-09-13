-- +goose Up

-- resolved_name/resolved_category (00011_fix_payment_series_resolved_view.sql)
-- are COALESCE(ps.clean_name, rep.display_name) - rep coming from a LEFT
-- JOIN LATERAL onto the series' most recent bank_transactions row. Both
-- sides can be NULL/empty at once: a payment_series with no clean_name
-- override and zero bank_transactions rows still pointing at it via
-- series_id. Every Go reader (server/payments/api.go's GetPaymentSeries/
-- GetLinkablePaymentSeries, server/items/enrich.go's bank-link lookup)
-- scans resolved_name into a plain string, so that NULL fails the row scan
-- outright ("converting NULL to string is unsupported") instead of
-- surfacing as a blank name - a crash the DB should never have been able to
-- hand a caller in the first place. Adding the '' fallback here, once, is
-- the fix; patching each Go call site with sql.NullString would just leave
-- the next reader to rediscover the same gap.
DROP VIEW "payment_series_resolved";

CREATE VIEW "payment_series_resolved" AS
SELECT
  ps.*,
  COALESCE(NULLIF(ps.clean_name, ''), rep.display_name, '') AS resolved_name,
  COALESCE(NULLIF(ps.category, ''), rep.category, '') AS resolved_category
FROM payment_series ps
LEFT JOIN LATERAL (
  SELECT COALESCE(NULLIF(t.clean_merchant_name, ''), t.counterparty_name, '') AS display_name, t.category
  FROM bank_transactions t
  WHERE t.series_id = ps.id
  ORDER BY t.booking_date DESC NULLS LAST
  LIMIT 1
) rep ON true;

-- A payment_series is only ever meant to exist as long as at least one
-- bank_transactions row backs it (that's the whole point of the table -
-- see 00003_payment_series.sql). One with zero backing rows AND no
-- tracked_items link is pure garbage: nothing in the product can reach it
-- except the two listing queries above, which is exactly what was
-- crashing on it. It predates the write-side fix landed alongside this
-- migration (server/payments/series.go's AttachTransactionToSeries now
-- rolls back instead of committing when its target transaction has
-- vanished mid-attach - see that file's errTransactionGone) plus the
-- now-fixed DisconnectBank orphan sweep (commit 55e4024) - this is a
-- one-time cleanup of what those bugs already left behind, not an
-- ongoing maintenance task. A series still linked to a tracked_item is
-- left alone even if it has no transactions right now; deleting it would
-- silently strip that item of its bank link via
-- tracked_items.series_id's ON DELETE SET NULL.
DELETE FROM payment_series ps
WHERE NOT EXISTS (SELECT 1 FROM bank_transactions t WHERE t.series_id = ps.id)
  AND NOT EXISTS (SELECT 1 FROM tracked_items ti WHERE ti.series_id = ps.id);

-- +goose Down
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
