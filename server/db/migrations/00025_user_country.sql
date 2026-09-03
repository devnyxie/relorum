-- +goose Up

-- Splits what used to be a single, mislabeled "Country" select in Settings
-- (which actually only ever read/wrote users.currency - see
-- settings-app.tsx's old profileCountry reverse-lookup, which could guess
-- wrong for any country sharing a currency with others) into two honest,
-- independent fields. Nullable and unset by default, same as currency
-- being a plain default rather than locale-detected - populated either by
-- the user in Settings or defaulted once from a connected bank account's
-- aspsp_country (see server/bank.go), same pattern already used for
-- currency there.
--
-- Also used server-side to compute "today" for fixed-cadence predicted_next
-- roll-forward (see countryTimezones/userToday in server/items.go) - the
-- server's own clock only knows the current instant, not which calendar
-- day that is for a specific human without knowing their timezone.
ALTER TABLE "users" ADD COLUMN "country" varchar;

-- +goose Down
ALTER TABLE "users" DROP COLUMN "country";
