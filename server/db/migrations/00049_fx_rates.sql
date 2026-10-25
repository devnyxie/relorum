-- +goose Up

-- ISO 4217: every code a bank, a user or a rate provider can mention.
-- minor_units drives rounding; selectable is what a user may display in
-- (each one fully covered by fx rates).
CREATE TABLE "currencies" (
  "code"        varchar(3) PRIMARY KEY CHECK ("code" ~ '^[A-Z]{3}$'),
  "name"        text NOT NULL,
  "minor_units" smallint NOT NULL CHECK ("minor_units" BETWEEN 0 AND 4),
  "selectable"  boolean NOT NULL DEFAULT false
);

-- Active codes from the ISO 4217 list one (published 2026-09-17), plus
-- withdrawn ones that still matter for history and fixed euro rates.
INSERT INTO "currencies" ("code", "name", "minor_units") VALUES
  ('AED', 'UAE Dirham', 2),
  ('AFN', 'Afghani', 2),
  ('ALL', 'Lek', 2),
  ('AMD', 'Armenian Dram', 2),
  ('AOA', 'Kwanza', 2),
  ('ARS', 'Argentine Peso', 2),
  ('AUD', 'Australian Dollar', 2),
  ('AWG', 'Aruban Florin', 2),
  ('AZN', 'Azerbaijan Manat', 2),
  ('BAM', 'Convertible Mark', 2),
  ('BBD', 'Barbados Dollar', 2),
  ('BDT', 'Taka', 2),
  ('BHD', 'Bahraini Dinar', 3),
  ('BIF', 'Burundi Franc', 0),
  ('BMD', 'Bermudian Dollar', 2),
  ('BND', 'Brunei Dollar', 2),
  ('BOB', 'Boliviano', 2),
  ('BOV', 'Mvdol', 2),
  ('BRL', 'Brazilian Real', 2),
  ('BSD', 'Bahamian Dollar', 2),
  ('BTN', 'Ngultrum', 2),
  ('BWP', 'Pula', 2),
  ('BYN', 'Belarusian Ruble', 2),
  ('BZD', 'Belize Dollar', 2),
  ('CAD', 'Canadian Dollar', 2),
  ('CDF', 'Congolese Franc', 2),
  ('CHE', 'WIR Euro', 2),
  ('CHF', 'Swiss Franc', 2),
  ('CHW', 'WIR Franc', 2),
  ('CLF', 'Unidad de Fomento', 4),
  ('CLP', 'Chilean Peso', 0),
  ('CNY', 'Yuan Renminbi', 2),
  ('COP', 'Colombian Peso', 2),
  ('COU', 'Unidad de Valor Real', 2),
  ('CRC', 'Costa Rican Colon', 2),
  ('CUP', 'Cuban Peso', 2),
  ('CVE', 'Cabo Verde Escudo', 2),
  ('CZK', 'Czech Koruna', 2),
  ('DJF', 'Djibouti Franc', 0),
  ('DKK', 'Danish Krone', 2),
  ('DOP', 'Dominican Peso', 2),
  ('DZD', 'Algerian Dinar', 2),
  ('EGP', 'Egyptian Pound', 2),
  ('ERN', 'Nakfa', 2),
  ('ETB', 'Ethiopian Birr', 2),
  ('EUR', 'Euro', 2),
  ('FJD', 'Fiji Dollar', 2),
  ('FKP', 'Falkland Islands Pound', 2),
  ('GBP', 'Pound Sterling', 2),
  ('GEL', 'Lari', 2),
  ('GHS', 'Ghana Cedi', 2),
  ('GIP', 'Gibraltar Pound', 2),
  ('GMD', 'Dalasi', 2),
  ('GNF', 'Guinean Franc', 0),
  ('GTQ', 'Quetzal', 2),
  ('GYD', 'Guyana Dollar', 2),
  ('HKD', 'Hong Kong Dollar', 2),
  ('HNL', 'Lempira', 2),
  ('HTG', 'Gourde', 2),
  ('HUF', 'Forint', 2),
  ('IDR', 'Rupiah', 2),
  ('ILS', 'New Israeli Sheqel', 2),
  ('INR', 'Indian Rupee', 2),
  ('IQD', 'Iraqi Dinar', 3),
  ('IRR', 'Iranian Rial', 2),
  ('ISK', 'Iceland Krona', 0),
  ('JMD', 'Jamaican Dollar', 2),
  ('JOD', 'Jordanian Dinar', 3),
  ('JPY', 'Yen', 0),
  ('KES', 'Kenyan Shilling', 2),
  ('KGS', 'Som', 2),
  ('KHR', 'Riel', 2),
  ('KMF', 'Comorian Franc', 0),
  ('KPW', 'North Korean Won', 2),
  ('KRW', 'Won', 0),
  ('KWD', 'Kuwaiti Dinar', 3),
  ('KYD', 'Cayman Islands Dollar', 2),
  ('KZT', 'Tenge', 2),
  ('LAK', 'Lao Kip', 2),
  ('LBP', 'Lebanese Pound', 2),
  ('LKR', 'Sri Lanka Rupee', 2),
  ('LRD', 'Liberian Dollar', 2),
  ('LSL', 'Loti', 2),
  ('LYD', 'Libyan Dinar', 3),
  ('MAD', 'Moroccan Dirham', 2),
  ('MDL', 'Moldovan Leu', 2),
  ('MGA', 'Malagasy Ariary', 2),
  ('MKD', 'Denar', 2),
  ('MMK', 'Kyat', 2),
  ('MNT', 'Tugrik', 2),
  ('MOP', 'Pataca', 2),
  ('MRU', 'Ouguiya', 2),
  ('MUR', 'Mauritius Rupee', 2),
  ('MVR', 'Rufiyaa', 2),
  ('MWK', 'Malawi Kwacha', 2),
  ('MXN', 'Mexican Peso', 2),
  ('MXV', 'Mexican Unidad de Inversion (UDI)', 2),
  ('MYR', 'Malaysian Ringgit', 2),
  ('MZN', 'Mozambique Metical', 2),
  ('NAD', 'Namibia Dollar', 2),
  ('NGN', 'Naira', 2),
  ('NIO', 'Cordoba Oro', 2),
  ('NOK', 'Norwegian Krone', 2),
  ('NPR', 'Nepalese Rupee', 2),
  ('NZD', 'New Zealand Dollar', 2),
  ('OMR', 'Rial Omani', 3),
  ('PAB', 'Balboa', 2),
  ('PEN', 'Sol', 2),
  ('PGK', 'Kina', 2),
  ('PHP', 'Philippine Peso', 2),
  ('PKR', 'Pakistan Rupee', 2),
  ('PLN', 'Zloty', 2),
  ('PYG', 'Guarani', 0),
  ('QAR', 'Qatari Rial', 2),
  ('RON', 'Romanian Leu', 2),
  ('RSD', 'Serbian Dinar', 2),
  ('RUB', 'Russian Ruble', 2),
  ('RWF', 'Rwanda Franc', 0),
  ('SAR', 'Saudi Riyal', 2),
  ('SBD', 'Solomon Islands Dollar', 2),
  ('SCR', 'Seychelles Rupee', 2),
  ('SDG', 'Sudanese Pound', 2),
  ('SEK', 'Swedish Krona', 2),
  ('SGD', 'Singapore Dollar', 2),
  ('SHP', 'Saint Helena Pound', 2),
  ('SLE', 'Leone', 2),
  ('SOS', 'Somali Shilling', 2),
  ('SRD', 'Surinam Dollar', 2),
  ('SSP', 'South Sudanese Pound', 2),
  ('STN', 'Dobra', 2),
  ('SVC', 'El Salvador Colon', 2),
  ('SYP', 'Syrian Pound', 2),
  ('SZL', 'Lilangeni', 2),
  ('THB', 'Baht', 2),
  ('TJS', 'Somoni', 2),
  ('TMT', 'Turkmenistan New Manat', 2),
  ('TND', 'Tunisian Dinar', 3),
  ('TOP', 'Pa’anga', 2),
  ('TRY', 'Turkish Lira', 2),
  ('TTD', 'Trinidad and Tobago Dollar', 2),
  ('TWD', 'New Taiwan Dollar', 2),
  ('TZS', 'Tanzanian Shilling', 2),
  ('UAH', 'Hryvnia', 2),
  ('UGX', 'Uganda Shilling', 0),
  ('USD', 'US Dollar', 2),
  ('USN', 'US Dollar (Next day)', 2),
  ('UYI', 'Uruguay Peso en Unidades Indexadas (UI)', 0),
  ('UYU', 'Peso Uruguayo', 2),
  ('UYW', 'Unidad Previsional', 4),
  ('UZS', 'Uzbekistan Sum', 2),
  ('VED', 'Bolívar Soberano', 2),
  ('VES', 'Bolívar Soberano', 2),
  ('VND', 'Dong', 0),
  ('VUV', 'Vatu', 0),
  ('WST', 'Tala', 2),
  ('XAD', 'Arab Accounting Dinar', 2),
  ('XAF', 'CFA Franc BEAC', 0),
  ('XCD', 'East Caribbean Dollar', 2),
  ('XCG', 'Caribbean Guilder', 2),
  ('XOF', 'CFA Franc BCEAO', 0),
  ('XPF', 'CFP Franc', 0),
  ('YER', 'Yemeni Rial', 2),
  ('ZAR', 'Rand', 2),
  ('ZMW', 'Zambian Kwacha', 2),
  ('ZWG', 'Zimbabwe Gold', 2)
,
  ('BGN', 'Bulgarian Lev', 2),
  ('HRK', 'Kuna', 2);

UPDATE "currencies" c SET "name" = v."name", "selectable" = true
FROM (VALUES
  ('USD', 'US dollar'), ('EUR', 'Euro'), ('GBP', 'Pound sterling'),
  ('PLN', 'Polish zloty'), ('CZK', 'Czech koruna'), ('HUF', 'Hungarian forint'),
  ('RON', 'Romanian leu'), ('BGN', 'Bulgarian lev'), ('DKK', 'Danish krone'),
  ('SEK', 'Swedish krona'), ('NOK', 'Norwegian krone'), ('ISK', 'Icelandic krona'),
  ('CHF', 'Swiss franc'), ('RUB', 'Russian ruble'), ('UAH', 'Ukrainian hryvnia'),
  ('TRY', 'Turkish lira'), ('KZT', 'Kazakhstani tenge'), ('GEL', 'Georgian lari'),
  ('CAD', 'Canadian dollar'), ('AUD', 'Australian dollar'), ('NZD', 'New Zealand dollar'),
  ('JPY', 'Japanese yen'), ('CNY', 'Chinese yuan'), ('INR', 'Indian rupee'),
  ('BRL', 'Brazilian real'), ('MXN', 'Mexican peso'), ('ILS', 'Israeli shekel'),
  ('AED', 'UAE dirham'), ('ZAR', 'South African rand'), ('SGD', 'Singapore dollar')
) AS v("code", "name")
WHERE c."code" = v."code";

ALTER TABLE "users" ADD CONSTRAINT "users_currency_fkey"
  FOREIGN KEY ("currency") REFERENCES "currencies" ("code");
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_currency_fkey"
  FOREIGN KEY ("currency") REFERENCES "currencies" ("code");
ALTER TABLE "bank_transactions" ADD CONSTRAINT "bank_transactions_currency_fkey"
  FOREIGN KEY ("currency") REFERENCES "currencies" ("code");
ALTER TABLE "bank_account_balances" ADD CONSTRAINT "bank_account_balances_currency_fkey"
  FOREIGN KEY ("currency") REFERENCES "currencies" ("code");
ALTER TABLE "payment_series" ADD CONSTRAINT "payment_series_currency_fkey"
  FOREIGN KEY ("currency") REFERENCES "currencies" ("code");

-- Where rates come from, best first. max_staleness_days: how long an
-- observation keeps answering later days (weekends, holidays, outages);
-- NULL never goes stale (legally fixed rates). The last_* columns are the
-- fetcher's health, shown on Settings > Admin > Rates.
CREATE TABLE "fx_sources" (
  "id"                 text PRIMARY KEY,
  "name"               text NOT NULL,
  "priority"           smallint NOT NULL UNIQUE,
  "max_staleness_days" smallint CHECK ("max_staleness_days" > 0),
  "last_success_at"    timestamptz,
  "last_error"         text,
  "last_error_at"      timestamptz
);
INSERT INTO "fx_sources" ("id", "name", "priority", "max_staleness_days") VALUES
  ('fixed', 'Fixed euro conversion rates', 0, NULL),
  ('ecb',   'European Central Bank reference rates', 1, 7),
  ('nbp_a', 'Narodowy Bank Polski, table A (daily)', 2, 7),
  ('nbp_b', 'Narodowy Bank Polski, table B (weekly)', 3, 14);

-- Rates exactly as published: 1 base = rate quote, on effective_date.
CREATE TABLE "fx_observations" (
  "source_id"      text NOT NULL REFERENCES "fx_sources" ("id"),
  "base"           varchar(3) NOT NULL REFERENCES "currencies" ("code"),
  "quote"          varchar(3) NOT NULL REFERENCES "currencies" ("code"),
  "effective_date" date NOT NULL,
  "rate"           numeric(20,10) NOT NULL CHECK ("rate" > 0),
  "fetched_at"     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("source_id", "base", "quote", "effective_date"),
  CHECK ("base" <> "quote")
);

-- Irrevocable euro conversion rates: they answer every day from adoption on.
INSERT INTO "fx_observations" ("source_id", "base", "quote", "effective_date", "rate") VALUES
  ('fixed', 'EUR', 'HRK', '2023-01-01', 7.53450),
  ('fixed', 'EUR', 'BGN', '2026-01-01', 1.95583);

-- One resolved rate per calendar day per currency, against EUR. Derived
-- from fx_observations by the fx package (never edited by hand); a missing
-- row means no source could answer that day.
CREATE TABLE "fx_daily" (
  "day"         date NOT NULL,
  "currency"    varchar(3) NOT NULL REFERENCES "currencies" ("code"),
  "per_eur"     numeric(20,10) NOT NULL CHECK ("per_eur" > 0),
  "source_id"   text NOT NULL REFERENCES "fx_sources" ("id"),
  "observed_on" date NOT NULL CHECK ("observed_on" <= "day"),
  PRIMARY KEY ("day", "currency")
);

-- +goose StatementBegin
-- How many units of to_cur one unit of from_cur is worth on day d; NULL
-- when either side has no rate that day.
CREATE FUNCTION "fx_rate"(from_cur varchar, to_cur varchar, d date)
RETURNS numeric LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN from_cur = to_cur THEN 1::numeric
              ELSE (SELECT t.per_eur / f.per_eur
                    FROM fx_daily f, fx_daily t
                    WHERE f.day = d AND t.day = d
                      AND f.currency = from_cur AND t.currency = to_cur) END
$$;
-- +goose StatementEnd

-- +goose Down

DROP FUNCTION "fx_rate"(varchar, varchar, date);
DROP TABLE "fx_daily";
DROP TABLE "fx_observations";
DROP TABLE "fx_sources";
ALTER TABLE "payment_series" DROP CONSTRAINT "payment_series_currency_fkey";
ALTER TABLE "bank_account_balances" DROP CONSTRAINT "bank_account_balances_currency_fkey";
ALTER TABLE "bank_transactions" DROP CONSTRAINT "bank_transactions_currency_fkey";
ALTER TABLE "bank_accounts" DROP CONSTRAINT "bank_accounts_currency_fkey";
ALTER TABLE "users" DROP CONSTRAINT "users_currency_fkey";
DROP TABLE "currencies";
