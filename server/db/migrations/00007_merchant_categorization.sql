-- +goose Up

-- In-house categorization (see server/categorize.go) instead of a
-- third-party enrichment vendor - one bank, one language, one person's
-- repetitive spending means a lookup table converges to good coverage
-- fast, without a new vendor dependency or sending transaction data
-- elsewhere. pattern is matched as an uppercase substring against
-- counterparty_name + description; credit_debit narrows a pattern (e.g.
-- a salary keyword) to only fire on that direction.
CREATE TABLE "merchant_categories" (
  "id" uuid PRIMARY KEY NOT NULL,
  "pattern" varchar NOT NULL,
  "category" varchar NOT NULL,
  "clean_name" varchar,
  "priority" integer NOT NULL DEFAULT 0,
  "credit_debit" varchar,
  "created_at" timestamp NOT NULL
);

CREATE UNIQUE INDEX "merchant_categories_pattern_idx" ON "merchant_categories" ("pattern");

ALTER TABLE "bank_transactions" ADD COLUMN "category" varchar;
ALTER TABLE "bank_transactions" ADD COLUMN "clean_merchant_name" varchar;

-- Seeded from patterns actually observed in real synced transaction data
-- this session (Erste Bank Polska, Polish-language remittance info).
-- Generic PSD2 labels that appear on nearly every transaction regardless
-- of category ("OBCIĄŻENIE"/"UZNANIE"/"TRANSAKCJA KARTĄ"/"ZAKUP BLIK") are
-- deliberately excluded as patterns - they'd match everything.
INSERT INTO "merchant_categories" ("id", "pattern", "category", "clean_name", "priority", "credit_debit", "created_at") VALUES
  (gen_random_uuid(), 'ZABKA', 'Groceries', 'Żabka', 0, NULL, now()),
  (gen_random_uuid(), 'ROSSMAN', 'Health', 'Rossman', 0, NULL, now()),
  (gen_random_uuid(), 'NETFLIX', 'Entertainment', 'Netflix', 0, NULL, now()),
  (gen_random_uuid(), 'WITTCHEN', 'Shopping', 'Wittchen', 0, NULL, now()),
  (gen_random_uuid(), 'STEAM', 'Entertainment', 'Steam', 0, NULL, now()),
  (gen_random_uuid(), 'BIEDRONKA', 'Groceries', 'Biedronka', 0, NULL, now()),
  (gen_random_uuid(), 'UBER TRIP', 'Transport', 'Uber Taxi', 5, NULL, now()),
  (gen_random_uuid(), 'UBER EATS', 'Dining', 'Uber Eats', 5, NULL, now()),
  -- Uber Meester (...) is Poland's Uber Eats name
  (gen_random_uuid(), 'UBER MEESTER', 'Dining', 'Uber Eats', 5, NULL, now()),
  -- Uber (General) - can be anything, so low priority
  (gen_random_uuid(), 'UBER', 'Uncategorized', 'Uber', 0, NULL, now()),
  (gen_random_uuid(), 'IKEA', 'Shopping', 'IKEA', 0, NULL, now()),
  (gen_random_uuid(), 'PEPCO', 'Shopping', 'Pepco', 0, NULL, now()),
  (gen_random_uuid(), 'BUTIK OPTYCZNY', 'Shopping', 'Butik Optyczny Aurum', 5, NULL, now()),
  (gen_random_uuid(), 'RESTAURACJA', 'Dining', NULL, 0, NULL, now()),
  (gen_random_uuid(), 'PIZZA', 'Dining', NULL, 0, NULL, now()),
  (gen_random_uuid(), 'KEBAB', 'Dining', NULL, 0, NULL, now()),
  (gen_random_uuid(), 'HINDUS FOOD', 'Dining', 'Hindus Food', 5, NULL, now()),
  (gen_random_uuid(), 'CHEWIE', 'Dining', 'Chewie', 0, NULL, now()),
  (gen_random_uuid(), 'KUCHNIA', 'Dining', NULL, 0, NULL, now()),
  (gen_random_uuid(), 'EXPRESS ORIENTAL', 'Dining', 'Express Oriental', 5, NULL, now()),
  (gen_random_uuid(), 'DOLADOWANIA.PLAY.PL', 'Bills & Subscriptions', 'Play (mobile top-up)', 5, NULL, now()),
  (gen_random_uuid(), 'PAYPRO', 'Bills & Subscriptions', 'PayPro', 0, NULL, now()),
  (gen_random_uuid(), 'WYNAGRODZENIE', 'Income', NULL, 5, 'CRDT', now()),
  (gen_random_uuid(), 'PRZELEW NA RACHUNEK W NASZYM BANKU', 'Transfer', NULL, 10, NULL, now()),
  (gen_random_uuid(), 'PRZELEW NA TELEFON', 'Transfer', NULL, 10, NULL, now()),
  (gen_random_uuid(), 'TRANSFER TO THE PHONE', 'Transfer', NULL, 10, NULL, now()),
  (gen_random_uuid(), 'GLOBAL GAMING', 'Entertainment', 'Global Gaming Service', 0, NULL, now()),
  (gen_random_uuid(), 'TRANSAKCJA EFX', 'Transfer', 'Currency exchange', 5, NULL, now()),
  (gen_random_uuid(), 'ZECCER', 'Services', 'Zeccer (printing)', 0, NULL, now()),
  (gen_random_uuid(), 'HALF PRICE', 'Shopping', 'Half Price', 0, NULL, now()),
  (gen_random_uuid(), 'CARREFOUR', 'Groceries', 'Carrefour', 0, NULL, now()),
  (gen_random_uuid(), 'WYNAJEM MIESZKANIA', 'Bills & Subscriptions', 'Rent', 5, NULL, now()),
  (gen_random_uuid(), 'PPRO FINANCIAL', 'Shopping', 'PPRO Financial', 0, NULL, now());

-- +goose Down
DROP TABLE "merchant_categories";
ALTER TABLE "bank_transactions" DROP COLUMN "category";
ALTER TABLE "bank_transactions" DROP COLUMN "clean_merchant_name";
