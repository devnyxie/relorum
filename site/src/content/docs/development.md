---
title: Development
description: Working on Relorum itself.
---

Relorum is a Next.js app in front of a Go API on Postgres. The web app
serves the API under `/api`, so the browser talks to one origin.

## Setup

You need Node 24 with pnpm (`corepack enable`), Go 1.26, Docker, and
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

`make check` runs everything CI does: types, lint, unit tests, `go vet` and
the Go tests. The Go tests use only `TEST_DATABASE_URL` (the `relorum_test`
database `make db` creates), never your development data.

## Database changes

Migrations are SQL files in `server/db/migrations`
([goose](https://github.com/pressly/goose)), embedded in the binary and
applied on start. Add one with `goose -dir server/db/migrations create <name> sql`;
each needs a working `-- +goose Down`. Model data relationally: foreign keys,
constraints and enums over loosely typed columns.

## Commits and releases

Commit subjects read `type: info`, with `feat`, `fix`, `adj`, `upd`,
`refactor`, `docs`, `chore` or `release`.

To release, bump `version` in `package.json`, add its entry to
`lib/changelog.json`, and push a `vX.Y.Z` tag. The release workflow publishes
both images to GHCR.

## This site

The landing page and documentation live in `site/`, an Astro site styled with
Tailwind. Pages are Markdown files in `site/src/content/docs/`; the sidebar
order is in `site/src/lib/nav.ts`.

```bash
cd site && pnpm install && pnpm dev
```

Search is built by Pagefind after the Astro build, so it only works on the
built site: `pnpm build && pnpm preview`.

The paintings are public domain, from the Art Institute of Chicago's
open-access collection. Each docs page names its own in
`src/lib/paintings.ts`.
