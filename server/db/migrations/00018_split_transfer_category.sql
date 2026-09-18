-- +goose Up

-- "Transfer" was overloaded to mean two unrelated things: a real internal
-- move between the user's own tracked accounts, and a catch-all for real
-- money leaving the account whose specific nature the categorizer
-- couldn't pin down (an opaque BLIK/Autopay purchase, a currency-
-- conversion fee, an ATM withdrawal, money sent to another person). Every
-- spend metric used to exclude category='Transfer' outright on the
-- assumption it meant "not really spent" - see
-- server/expenses/expenses.go's notInternalTransferSQL, which now excludes
-- only a real same-user account-to-account move (matched by IBAN, not by
-- category), so nothing here should still be labeled in a way that implies
-- "doesn't count". Renamed to "Other" for that leftover catch-all. A loan
-- installment payment is cleanly identifiable (a specific recurring bank
-- description, see merchants/seed.go's SPŁATY RATY pattern) and
-- behaviorally distinct from the rest - a fixed recurring obligation, not
-- discretionary spend - so it gets its own "Debt & Loans" category instead
-- of folding into "Other".
--
-- Order matters under the expense_categories(name) FK: insert the new
-- category names first, repoint every referencing table's rows, then
-- delete the old name (never valid to point at a nonexistent name in
-- between). transaction_reports.category is a deliberate point-in-time
-- snapshot (see 00005_bank_sync.sql) and is NOT a foreign key - it's left
-- untouched so a historical report still reads exactly as it did when the
-- user filed it.
INSERT INTO "expense_categories" ("name", "sort_order") VALUES
  ('Other', 9),
  ('Debt & Loans', 11);

-- bank_transactions_preserve_manual_overrides (00005_bank_sync.sql) forces
-- category back to its old value on UPDATE whenever category_manual is
-- true, specifically to protect a user's manual edit from being silently
-- clobbered by an automated recategorize pass. A one-time taxonomy rename
-- is a different situation: a user who manually chose "Transfer" chose the
-- closest available category at the time, and that name is being retired
-- outright, not second-guessed - so the trigger must be bypassed here or
-- those rows would keep pointing at a category name that no longer exists.
ALTER TABLE "bank_transactions" DISABLE TRIGGER "bank_transactions_preserve_manual_overrides";
UPDATE "bank_transactions" SET "category" = 'Other' WHERE "category" = 'Transfer';
ALTER TABLE "bank_transactions" ENABLE TRIGGER "bank_transactions_preserve_manual_overrides";

UPDATE "payment_series" SET "category" = 'Other' WHERE "category" = 'Transfer';
UPDATE "merchants" SET "default_category" = 'Other' WHERE "default_category" = 'Transfer';
UPDATE "tracked_items" SET "binding_category" = 'Other' WHERE "binding_category" = 'Transfer';
UPDATE "category_corrections" SET "category" = 'Other' WHERE "category" = 'Transfer';

DELETE FROM "expense_categories" WHERE "name" = 'Transfer';

-- +goose Down
INSERT INTO "expense_categories" ("name", "sort_order") VALUES ('Transfer', 9);

ALTER TABLE "bank_transactions" DISABLE TRIGGER "bank_transactions_preserve_manual_overrides";
UPDATE "bank_transactions" SET "category" = 'Transfer' WHERE "category" IN ('Other', 'Debt & Loans');
ALTER TABLE "bank_transactions" ENABLE TRIGGER "bank_transactions_preserve_manual_overrides";

UPDATE "payment_series" SET "category" = 'Transfer' WHERE "category" IN ('Other', 'Debt & Loans');
UPDATE "merchants" SET "default_category" = 'Transfer' WHERE "default_category" IN ('Other', 'Debt & Loans');
UPDATE "tracked_items" SET "binding_category" = 'Transfer' WHERE "binding_category" IN ('Other', 'Debt & Loans');
UPDATE "category_corrections" SET "category" = 'Transfer' WHERE "category" IN ('Other', 'Debt & Loans');

DELETE FROM "expense_categories" WHERE "name" IN ('Other', 'Debt & Loans');
