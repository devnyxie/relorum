-- +goose Up

-- Which countries' Foursquare place data this instance has imported. The
-- places themselves belong to their country's import, so replacing or
-- removing a country is one row here.
CREATE TABLE "place_datasets" (
  "country"     varchar(2) PRIMARY KEY,
  "imported_at" timestamptz NOT NULL DEFAULT now()
);

INSERT INTO "place_datasets" ("country") SELECT DISTINCT "country" FROM "fsq_places";

ALTER TABLE "fsq_places"
  ADD CONSTRAINT "fsq_places_country_fkey"
  FOREIGN KEY ("country") REFERENCES "place_datasets"("country") ON DELETE CASCADE;

-- +goose Down
ALTER TABLE "fsq_places" DROP CONSTRAINT "fsq_places_country_fkey";
DROP TABLE "place_datasets";
