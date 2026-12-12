# Contributing

Relorum is a Next.js app (`app/`, `components/`, `lib/`) in front of a Go API
(`server/`) on Postgres. The web app serves the API under `/api` (see
`proxy.ts`), so the browser only ever talks to one origin.

## Setup

Needs Node 24 with pnpm (`corepack enable`), Go 1.26, Docker, and
[air](https://github.com/air-verse/air) for API live reload.

```bash
pnpm install
cp server/.env.example server/.env
scripts/pull-icons.sh        # brand icons, not committed
make dev                     # Postgres, API on :8090, web on :3000
```

With `SEED_DEV_DATA=true` (the default in `server/.env.example`), demo
accounts are created on start: sign in as `demo@relorum.local` with
`devpassword123`. `go run . reseed-demo` in `server/` rebuilds them.

## Checks

`make check` runs everything CI does: types, lint, unit tests, `go vet`, and
the Go tests. The Go tests use only `TEST_DATABASE_URL` (the `relorum_test`
database `make db` creates), never your development data.

## Database changes

Migrations are SQL files in `server/db/migrations` ([goose](https://github.com/pressly/goose)),
embedded in the binary and applied on start. Add one with
`goose -dir server/db/migrations create <name> sql`; each needs a working
`-- +goose Down`. Model data relationally: foreign keys, constraints and
enums over loosely typed columns.

## Releases

Bump `version` in `package.json`, add its entry to `lib/changelog.json`, and
push a `vX.Y.Z` tag. The release workflow publishes both images to GHCR.
