-- +goose Up

-- "Other" (see 00018_split_transfer_category.sql) turned out to conflate
-- two genuinely different things: a real transfer to a person or account
-- (e.g. "transfer to my mother" - PRZELEW NA RACHUNEK W NASZYM BANKU, or a
-- BLIK phone transfer), and a genuinely unidentified purchase (an opaque
-- BLIK/Autopay charge, an ATM withdrawal, a currency-conversion fee).
-- Sending money to a person isn't "spend with an unknown cause" - it's a
-- transfer, and deserves to read as one. Re-adds "Transfer" as a real
-- category (distinct from the fold-in "Other" catch-all - see
-- merchants/seed.go for which patterns move where) and reassigns the
-- existing rows that actually match a transfer pattern; the rest of
-- "Other" stays "Other". No FK hazard this time (unlike 00018): "Other"
-- and "Debt & Loans" both remain valid, so nothing needs the manual-
-- override trigger disabled - existing rows just gain a third valid value
-- to move to, applied by a fresh RecategorizeAll pass (see server/main.go
-- boot / POST /bank/expenses/recategorize), not by this migration.
INSERT INTO "expense_categories" ("name", "sort_order") VALUES ('Transfer', 12);

-- +goose Down
-- Any row RecategorizeAll moved to 'Transfer' reverts to 'Other' - the
-- safest fallback, matching what 00018 already treats as the catch-all.
UPDATE "bank_transactions" SET "category" = 'Other' WHERE "category" = 'Transfer';
UPDATE "payment_series" SET "category" = 'Other' WHERE "category" = 'Transfer';
UPDATE "merchants" SET "default_category" = 'Other' WHERE "default_category" = 'Transfer';
UPDATE "tracked_items" SET "binding_category" = 'Other' WHERE "binding_category" = 'Transfer';
UPDATE "category_corrections" SET "category" = 'Other' WHERE "category" = 'Transfer';

DELETE FROM "expense_categories" WHERE "name" = 'Transfer';
