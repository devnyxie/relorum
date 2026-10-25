-- +goose Up

-- The user's currency is the one totals add up in; every amount keeps its
-- own. Named for that, and no longer a default other rows inherit: an item
-- is priced in the currency it's created with (a bank's, or the one picked).
ALTER TABLE "users" RENAME COLUMN "currency" TO "primary_currency";
ALTER TABLE "users" RENAME CONSTRAINT "users_currency_fkey" TO "users_primary_currency_fkey";
DROP TRIGGER "tracked_items_currency_default" ON "tracked_items";
DROP FUNCTION "currency_default_from_user"();

-- +goose Down

-- +goose StatementBegin
CREATE FUNCTION "currency_default_from_user"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."currency" IS NULL THEN
    SELECT u."currency" INTO NEW."currency" FROM "users" u WHERE u."id" = NEW."user_id";
  END IF;
  RETURN NEW;
END $$;
-- +goose StatementEnd
ALTER TABLE "users" RENAME CONSTRAINT "users_primary_currency_fkey" TO "users_currency_fkey";
ALTER TABLE "users" RENAME COLUMN "primary_currency" TO "currency";
CREATE TRIGGER "tracked_items_currency_default" BEFORE INSERT ON "tracked_items"
  FOR EACH ROW EXECUTE FUNCTION "currency_default_from_user"();
