-- +goose Up
-- What the categorizer itself says about a bank's transaction, kept next to
-- the label shown, which a rule or the user may have changed. Deleting a
-- rule, or undoing one, can then hand a payment back its own label instead
-- of leaving the rule's behind. Unknown (NULL) for a label changed before
-- this, until the next recategorize.
ALTER TABLE "transactions"
  ADD COLUMN "auto_category" varchar REFERENCES "expense_categories" ("name"),
  ADD COLUMN "auto_title" varchar;
UPDATE "transactions" SET "auto_category" = "category" WHERE "account_kind" = 'bank' AND "category_source" = 'auto';
UPDATE "transactions" SET "auto_title" = "clean_merchant_name" WHERE "account_kind" = 'bank' AND "title_source" = 'auto';

-- +goose Down
ALTER TABLE "transactions" DROP COLUMN "auto_title", DROP COLUMN "auto_category";
