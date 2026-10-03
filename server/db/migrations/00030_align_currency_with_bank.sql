-- +goose Up

-- A user with bank accounts in exactly one currency must display in it (see
-- server/user/currency.go). Realigns users who chose otherwise before the
-- server enforced it. Currency list mirrors user.AllowedCurrencies.
UPDATE "users" u
SET "currency" = b."currency"
FROM (
  SELECT bc."user_id", MIN(ba."currency") AS "currency"
  FROM "bank_accounts" ba
  JOIN "bank_connections" bc ON bc."id" = ba."connection_id"
  GROUP BY bc."user_id"
  HAVING COUNT(DISTINCT ba."currency") = 1
     AND MIN(ba."currency") IN ('USD', 'EUR', 'GBP', 'PLN', 'CZK', 'HUF', 'RON', 'DKK')
) b
WHERE u."id" = b."user_id" AND u."currency" <> b."currency";

-- +goose Down
-- Data realignment; nothing to undo.
