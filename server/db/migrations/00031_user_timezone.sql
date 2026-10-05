-- +goose Up

-- The user's own IANA time zone: month boundaries, "today" and schedule days
-- follow the person, not the bank or a hard-coded country. Existing users get
-- the zone their country implied until now.
ALTER TABLE "users" ADD COLUMN "timezone" varchar NOT NULL DEFAULT 'UTC';

UPDATE "users" SET "timezone" = CASE "country"
  WHEN 'GB' THEN 'Europe/London'
  WHEN 'PL' THEN 'Europe/Warsaw'
  WHEN 'AT' THEN 'Europe/Vienna'
  WHEN 'CZ' THEN 'Europe/Prague'
  WHEN 'SK' THEN 'Europe/Bratislava'
  WHEN 'RO' THEN 'Europe/Bucharest'
  WHEN 'HU' THEN 'Europe/Budapest'
  WHEN 'HR' THEN 'Europe/Zagreb'
  WHEN 'DK' THEN 'Europe/Copenhagen'
  ELSE 'UTC'
END;

-- New accounts get their currency/country from signup (browser region), so
-- the column defaults are only a last resort.
ALTER TABLE "users" ALTER COLUMN "currency" SET DEFAULT 'USD';
ALTER TABLE "users" ALTER COLUMN "country" SET DEFAULT 'US';

-- +goose Down
ALTER TABLE "users" ALTER COLUMN "country" SET DEFAULT 'PL';
ALTER TABLE "users" ALTER COLUMN "currency" SET DEFAULT 'PLN';
ALTER TABLE "users" DROP COLUMN "timezone";
