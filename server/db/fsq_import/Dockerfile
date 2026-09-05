# Linux DuckDB environment for testing server/db/fsq_import/extract.sql
# against Foursquare's Iceberg REST catalog - not part of the production
# image, only used via docker-compose.yml's "duckdb" service (profile
# "tools") to rule out anything macOS/host-specific when a query behaves
# differently here than on a real Linux box.
FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && \
    curl -fsSL https://install.duckdb.org | sh && \
    ln -s /root/.duckdb/cli/latest/duckdb /usr/local/bin/duckdb && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /work
ENTRYPOINT ["duckdb"]
