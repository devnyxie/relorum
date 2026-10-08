-- +goose Up

-- Concurrent syncs used to run ReconcileSeries in parallel; each minted its
-- own replacement series and only the last kept the transactions, leaving
-- the rest empty with stale stats (now serialized, see
-- payments.ReconcileSeries). Remove those leftovers: series with no charges
-- that carry no user decision, the same rule reconcile now applies itself.
DELETE FROM "payment_series" ps
WHERE ps."status" IN ('pending', 'suggested')
  AND NOT EXISTS (SELECT 1 FROM "bank_transactions" t WHERE t."series_id" = ps."id")
  AND NOT EXISTS (SELECT 1 FROM "tracked_items" ti WHERE ti."series_id" = ps."id");

-- +goose Down

-- Nothing to restore: the deleted rows had no transactions behind them.
