# Making a country's place data file

Self-hosters load place data with `relorum import-places <country>`, which
downloads `places-<cc>.parquet` from the
[`places` release](https://github.com/devnyxie/relorum/releases/tag/places).
This directory makes those files from Foursquare's open
[FSQ OS Places](https://docs.foursquare.com/data-products/docs/access-fsq-os-places)
dataset (Apache 2.0).

## Make one

You need DuckDB and a Places Portal token (places.foursquare.com) with the
"OS Places" dataset enabled. The country must have a row in
`extract.sql`'s `country_locality_suffixes`.

```bash
cd server/db/fsq_import
FSQ_COUNTRY=CZ FSQ_PLACES_TOKEN=... duckdb < extract.sql
mv fsq_places_extract.parquet places-cz.parquet
duckdb -c "SELECT country, count(*) FROM 'places-cz.parquet' GROUP BY 1"
```

`compose.yml` runs the same in a Debian container if your DuckDB
misbehaves:

```bash
FSQ_COUNTRY=CZ docker compose run --rm -T -e FSQ_COUNTRY duckdb < extract.sql
```

DuckDB's Iceberg extension sometimes hangs reading the data (it resolves a
nonexistent S3 host, see duckdb/duckdb-iceberg#792). Running it again, or
on another Linux machine, has worked.

## Publish it

Upload the file to the `places` release, replacing an older one with the
same name, and add the country to the list on the docs' Place data page.
Test it with `relorum import-places cz` on a local install.

## Notes

- `locality` is cleaned at extract time: leading postal codes and trailing
  country names are stripped, because lookups match it exactly.
- Every lookup is scoped to the user's country, so countries never mix.
