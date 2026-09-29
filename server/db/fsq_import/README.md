# Foursquare Places import

Populates `fsq_places` (schema: `server/db/migrations/00007_fsq_places.sql`,
`00027_fsq_places_country.sql`) from Foursquare's "FSQ OS Places" dataset,
one country at a time. The running server never talks to Foursquare - it
only reads every `fsq_places_*.parquet` file in this directory once,
automatically, the first time it boots against an empty `fsq_places` table
(see `server/fsq/places_loader.go`). Currently populated: `fsq_places_pl.parquet`
(Poland) and `fsq_places_cz.parquet` (Czechia). Add another country by
running the extract below with a different `COUNTRY` and dropping the
result next to the existing files as `fsq_places_<cc>.parquet`; nothing
else needs to change.

## Known issue: run extract.sql from Linux, not this Mac/Docker

`duckdb < extract.sql` reliably **hangs** on this Mac (both the host and the
`duckdb` Docker service below) partway through the real data read, even
with a valid token. Caught it with `lsof` mid-hang: DuckDB opens a
connection to `s3-us-east-1-r-w.amazonaws.com` - a hostname that doesn't
exist (`NXDOMAIN` on every resolver tried, including this Mac's DNS,
Ubuntu's, and Foursquare's own). That's DuckDB's Iceberg extension
mis-resolving a vended-credentials S3 location, not a token/network/OS
config issue here - same family as the known upstream bug
[duckdb/duckdb-iceberg#792](https://github.com/duckdb/duckdb-iceberg/issues/792).
It's non-deterministic (depends which data file gets picked), so a plain
Linux box isn't guaranteed to work either, but it's the only environment
that's actually worked so far.

**Working approach: run it over SSH on any Linux machine with DuckDB
installed** (confirmed working against a home Ubuntu server). Set
`COUNTRY` to whichever ISO 3166-1 alpha-2 code you're extracting - the
remote shell doesn't inherit local env vars over this pipe, so both the
token and the country are inlined into the query text before it ships,
same reason:

```bash
# 1. Push the token- and country-filled query to the remote box and run it there.
COUNTRY=CZ  # or PL, etc. - must have a row in extract.sql's country_locality_suffixes
TOKEN=$(grep '^FSQ_PLACES_TOKEN=' server/.env | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')
sed -e "s|TOKEN getenv('FSQ_PLACES_TOKEN')|TOKEN '$TOKEN'|" \
    -e "s|getenv('FSQ_COUNTRY')|'$COUNTRY'|g" \
    server/db/fsq_import/extract.sql \
  | ssh user@linux-host "cd /tmp && duckdb" > /tmp/fsq_extract.log 2>&1

# 2. Pull the result back into the repo, named for the country.
LOWER_COUNTRY=$(echo "$COUNTRY" | tr 'A-Z' 'a-z')
scp "user@linux-host:/tmp/fsq_places_extract.parquet" \
  "server/db/fsq_import/fsq_places_${LOWER_COUNTRY}.parquet"
ssh user@linux-host "rm -f /tmp/fsq_places_extract.parquet"

# 3. Verify.
duckdb -c "SELECT count(*), country FROM read_parquet('server/db/fsq_import/fsq_places_${LOWER_COUNTRY}.parquet') GROUP BY country;"
# expect ~1.5M rows for PL; a smaller number for a smaller country like CZ
```

Then restart the local dev server - it auto-loads every `fsq_places_*.parquet`
file present the next time `fsq_places` is empty. To force a reload without
a full DB wipe:

```bash
docker exec -i postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "TRUNCATE fsq_places;"
```

`extract.sql` itself already `DROP SECRET IF EXISTS iceberg_secret` before
creating a fresh one - a stale persisted DuckDB secret
(`~/.duckdb/stored_secrets/`) can otherwise shadow a newly-issued token.

## Unsolved: these files have no real distribution story

`*.parquet` is gitignored here, deliberately - 94MB of binary, non-diffable
data has no business in git history. But that leaves no actual mechanism
for getting a freshly extracted file to everywhere it's needed (a
developer's laptop, any other local dev machine, the production host) -
right now that's 100% manual (scp it by hand, per file, per machine,
per country added), with nothing tracking which machine has which
country's file or how stale it is. That's the real gap, not yet
solved - candidates are Git LFS (keeps it in GitHub, outside normal git
objects, but adds a storage/bandwidth quota to think about) or the app's
own MinIO object storage (`server/objectstore`, already deployed - the
server would fetch these at boot instead of reading local disk, but that's
a real change to `places_loader.go`'s load path, not a config tweak).
Needs a decision before this stops being ad hoc.

## Optional: Linux DuckDB container for local testing

`docker-compose.yml` has a profiled `duckdb` service (Debian + DuckDB CLI)
for ruling out host-specific weirdness - but per the known issue above, it
hits the same hang as this Mac, so it doesn't currently help with a real
extract. Useful mainly to confirm "yes, still hangs here too":

```bash
docker-compose --profile tools build duckdb
docker-compose --profile tools run --rm -T duckdb < server/db/fsq_import/extract.sql
```

## Notes

- `locality` is normalized at extract time (strip leading postal codes,
  trailing country-name noise from `country_locality_suffixes`) -
  conservative, not full normalization. Adding a country whose locality
  data has its own trailing-noise pattern means adding a row there, not a
  new regex.
- `fsq_immutable_unaccent()` (defined in `00007_fsq_places.sql`) is
  Postgres' generic `unaccent` dictionary, not a Polish-specific one - it
  already handles Czech diacritics the same way, so no schema change was
  needed there. The Go-side equivalent (`server/fsq/places_lookup.go`) is
  a general Unicode-decomposition fold for the same reason.
- The nationwide fallback query in `server/fsq/places_lookup.go`
  (`countryWideCategoryPlurality` et al.) is scoped by the transaction's
  own country (`fsq_places.country`) - once more than one country's rows
  share the table, an unscoped nationwide query would let e.g. a Czech
  merchant's data influence a Polish user's fallback match.
- A full local DB wipe leaves `fsq_places` at 0 rows until the server next
  boots with at least one `fsq_places_*.parquet` file present - expected,
  self-heals.
