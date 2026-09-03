-- +goose Up

-- Price only ever lived inside sparse item_events rows - monthlyEquivalent
-- (lib/jinsei.ts) reads history[0]'s price, which zeroes out the instant an
-- item is logged once without one (the normal case; the quick Log button
-- never asks for a price). Worse for subscription/obligation: createItem
-- treats them as forward-looking and seeds no item_events row at all, so
-- the price entered at creation - required by validation - was persisted
-- nowhere. A stable per-item price, separate from the log ledger, fixes
-- both: it's the "current known price" surfaced in Monthly Recurring and
-- editable directly, decoupled from whether/how recently the item's been
-- logged.
ALTER TABLE "tracked_items" ADD COLUMN "price" numeric;

-- +goose Down
ALTER TABLE "tracked_items" DROP COLUMN "price";
