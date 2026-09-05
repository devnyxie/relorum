-- +goose Up

-- Two independent, static vocabularies that used to be bare unconstrained
-- strings duplicated (with no referential integrity) across several tables:
--   - expense_categories: the bank-transaction/payment-series taxonomy
--     (Groceries, Dining, ... - see allowedEditCategories in
--     server/expenses.go, mirrored by EDITABLE_CATEGORIES in
--     expenses-app.tsx).
--   - item_categories: the tracked-item taxonomy (Household, Health & care,
--     ... - see CATEGORIES in lib/jinsei.ts). A completely different set of
--     values from expense_categories despite both being called "category" -
--     kept as two tables, not one, so a typo can never cross-assign an item
--     category where an expense category belongs or vice versa.
-- Both are seeded here and referenced via FK from here on, rather than
-- being live-writable through the API - the categorization *rules* stay in
-- Go code (server/merchant_categories_seed.go), per the reasoning in the
-- old 00016_drop_merchant_categories.sql ("a live-writable categorization
-- table is dangerous"); these tables only need to exist so a category
-- value can never be a typo.
CREATE TABLE "expense_categories" (
  "name" varchar PRIMARY KEY,
  "sort_order" integer NOT NULL
);

INSERT INTO "expense_categories" ("name", "sort_order") VALUES
  ('Groceries', 0),
  ('Dining', 1),
  ('Transport', 2),
  ('Shopping', 3),
  ('Bills & Subscriptions', 4),
  ('Income', 5),
  ('Services', 6),
  ('Health', 7),
  ('Entertainment', 8),
  ('Transfer', 9),
  ('Uncategorized', 10);

CREATE TABLE "item_categories" (
  "name" varchar PRIMARY KEY,
  "sort_order" integer NOT NULL
);

INSERT INTO "item_categories" ("name", "sort_order") VALUES
  ('Household', 0),
  ('Health & care', 1),
  ('Digital', 2),
  ('Home & tech', 3),
  ('Finance', 4),
  ('Transport', 5);

-- +goose Down
DROP TABLE "item_categories";
DROP TABLE "expense_categories";
