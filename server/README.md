### Database

```bash
brew install colima docker
colima start
make start
```

### Migrations (goose)

Migrations live in `db/migrations/`, each file has a `-- +goose Up` and `-- +goose Down` section. Goose tracks which ones have run in a `goose_db_version` table it creates in the database itself, so `up` only ever applies what's new. This will allow us to change the schema over time without losing data, and to roll back a bad migration if needed.

```bash
export GOOSE_DRIVER=postgres && export GOOSE_DBSTRING="postgres://username:password@localhost:5432/default?sslmode=disable"
# apply all pending migrations
goose -dir db/migrations up
# create a new empty migration file
goose -dir db/migrations create <name> sql
# check what's applied vs pending
goose -dir db/migrations status
# roll back the most recent migration
goose -dir db/migrations down
```

Migrations are ran on startup in `server/main.go`:

```go
if err := goose.Up(db, "db/migrations"); err != nil {
    log.Fatalf("failed to run migrations: %v", err)
}
```

Each migration needs both directions because goose (and most migration tools) treat them as a pair:

- **Up** is what gets applied going forward (`goose up`).
- **Down** is the exact inverse, used to roll back a bad migration (`goose down`) without having to hand-write a fix or restore a backup. If `Down` is missing or wrong, a bad migration becomes very hard to undo cleanly — you can't back the database out of it, only forward through another migration.

## Choices

- `sqlc`: generates type-safe Go code from SQL queries. Decided not to use it simply because I want to write Go code.
- `goose`: database migration tool.
