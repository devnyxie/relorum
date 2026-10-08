-- +goose Up

-- The trigger couldn't tell an automated write from a user's own re-edit, so
-- a second manual edit (and every repeat series-wide edit) was silently
-- discarded. Automated writers (bank sync upsert, recategorize, series
-- attach) now guard the *_manual columns themselves.
DROP TRIGGER "bank_transactions_preserve_manual_overrides" ON "bank_transactions";
DROP FUNCTION preserve_manual_transaction_overrides();

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION preserve_manual_transaction_overrides() RETURNS trigger AS $$
BEGIN
  IF OLD.category_manual THEN
    NEW.category := OLD.category;
    NEW.category_generic := OLD.category_generic;
  END IF;
  IF OLD.clean_merchant_name_manual THEN
    NEW.clean_merchant_name := OLD.clean_merchant_name;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
-- +goose StatementEnd

CREATE TRIGGER "bank_transactions_preserve_manual_overrides"
  BEFORE UPDATE ON "bank_transactions"
  FOR EACH ROW EXECUTE FUNCTION preserve_manual_transaction_overrides();
