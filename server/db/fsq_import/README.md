# Foursquare Places import

Populates `fsq_places` (schema: `server/db/migrations/00007_fsq_places.sql`)
from Foursquare's "FSQ OS Places" dataset, filtered to Poland. The running
server never talks to Foursquare - it only reads `fsq_places_pl.parquet` in
this directory once, automatically, the first time it boots against an
empty `fsq_places` table (see `server/fsq_places_loader.go`).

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
installed** (confirmed working against a home Ubuntu server):

```bash
# 1. Push the token-filled query to the remote box and run it there.
TOKEN=$(grep '^FSQ_PLACES_TOKEN=' server/.env | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')
sed "s|TOKEN getenv('FSQ_PLACES_TOKEN')|TOKEN '$TOKEN'|" server/db/fsq_import/extract.sql \
  | ssh user@linux-host "cd /tmp && duckdb" > /tmp/fsq_extract.log 2>&1

# 2. Pull the result back into the repo.
scp user@linux-host:/tmp/fsq_extract/fsq_places_pl.parquet \
  server/db/fsq_import/fsq_places_pl.parquet
ssh user@linux-host "rm -f /tmp/fsq_places_pl.parquet"

# 3. Verify.
duckdb -c "SELECT count(*) FROM read_parquet('server/db/fsq_import/fsq_places_pl.parquet');"
# expect ~1.5M rows for country='PL'
```

Then restart the local dev server - it auto-loads the new file the next
time `fsq_places` is empty. To force a reload without a full DB wipe:

```bash
docker exec -i postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "TRUNCATE fsq_places;"
```

`extract.sql` itself already `DROP SECRET IF EXISTS iceberg_secret` before
creating a fresh one - a stale persisted DuckDB secret
(`~/.duckdb/stored_secrets/`) can otherwise shadow a newly-issued token.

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
  trailing "Polska"/"POLAND" noise) - conservative, not full normalization.
- `fsq_immutable_unaccent()` (defined in `00007_fsq_places.sql`) handles
  Polish diacritics at query time - don't transliterate at import time.
- A full local DB wipe leaves `fsq_places` at 0 rows until the server next
  boots with `fsq_places_pl.parquet` present - expected, self-heals.
