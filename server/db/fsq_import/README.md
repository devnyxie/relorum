# Foursquare Places import

Populates `fsq_places` (schema: `server/db/migrations/00007_fsq_places.sql`)
from Foursquare's open-sourced "FSQ OS Places" dataset, filtered to
Poland. See `docs/ideas/foursquare-places-categorization.md` for the full
design and how this fits into categorization.

The running server never talks to Foursquare at runtime - it only reads
the local `fsq_places_pl.parquet` file in this directory
(`server/fsq_places_loader.go`), and only does that once, automatically,
the first time it boots against a database where `fsq_places` is empty
(typically right after a migration reset). There is no separate load
script or `psql`/`duckdb` step required to get data into Postgres anymore

- just make sure the Parquet file below is present and restart the server.

## Refreshing the dataset (maintainer-only)

The one step that's still a manual, offline, maintainer-run operation is
pulling a _fresh_ extract from Foursquare - that needs `duckdb` and a
network-gated personal access token, neither of which the deployed server
should depend on.

### Prerequisites

- `duckdb` CLI installed (`brew install duckdb`), with its `httpfs`
  extension (auto-installed by `extract.sql` on first run).
- A Foursquare Places Portal (places.foursquare.com) personal access
  token, with the **OS Places** dataset enabled on the account -
  confirmed the hard way that "OS Categories" and "OS Places" are gated
  independently, so a token can authenticate fine and still show zero
  tables if only Categories was ever enabled.

### Run it

```bash
cd server/db/fsq_import
FSQ_PLACES_TOKEN=<your places portal token> duckdb < extract.sql
```

This overwrites `fsq_places_pl.parquet` in place (slow - full remote scan,
tens of seconds to a few minutes). The next time the server restarts with
`fsq_places` empty, it loads the new file automatically.

### Forcing a reload without a full DB wipe

The server only auto-loads when `fsq_places` is empty, so refreshing an
already-populated table needs one manual step first:

```bash
docker exec -i postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "TRUNCATE fsq_places;"
```

then restart the server - the next boot's empty-table check picks up the
new Parquet file exactly like a post-wipe first load.

### Verify

```bash
# Row count sanity check - confirmed real number for country='PL' is
# ~1.5M rows. Off by an order of magnitude usually means the country
# filter or source table is wrong. The server also logs the row count it
# loaded on startup (server/fsq_places_loader.go).
docker exec -i postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -c "SELECT count(*) FROM fsq_places;"

# Spot-check known chains for encoding correctness (Polish diacritics
# surviving the Parquet round-trip).
docker exec -i postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -c "SELECT name, locality FROM fsq_places WHERE lower(name) LIKE '%zabka%' OR lower(name) LIKE '%biedronka%' LIMIT 10;"
```

## Notes

- `locality` is normalized at extract time (strip leading postal codes,
  trailing "Polska"/"POLAND" country-name noise) - the raw dataset is
  otherwise very messy for this field (confirmed real duplicated
  spellings for the same city). This is a conservative first pass, not
  full normalization - if match quality on a specific city looks off,
  check `SELECT DISTINCT locality FROM fsq_places WHERE locality ILIKE
'%<city>%'` first before assuming the name-matching logic is at fault.
- **Diacritics are a separate, already-handled concern from the above**:
  `locality` legitimately carries real Polish diacritics ("Wrocław"),
  while city tokens extracted from bank descriptions are plain ASCII
  ("Wroclaw") - the matching query (`server/places_lookup.go`) compares
  both sides through `fsq_immutable_unaccent()` (defined in
  `00007_fsq_places.sql`) specifically so this isn't a silent zero-match
  bug. Don't "fix" this by transliterating `locality` at import time -
  the unaccent-at-query-time approach is deliberate and already correct.
- `server/fsq_places_loader.go` drops both indexes before the bulk copy
  and rebuilds them after - inserting 1.5M rows with the `pg_trgm` GIN
  index already live is dramatically slower than index-free copy +
  rebuild (the difference between "looks hung after a minute" and "done
  in seconds").
- A full local DB wipe (exactly what the migration squash in
  `server/db/migrations/` required) leaves `fsq_places` at 0 rows -
  this is expected and self-heals on the next server start as long as
  `fsq_places_pl.parquet` is still present in this directory, which it is
  by default (checked into the repo).
