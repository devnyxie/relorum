---
title: Development
description: Working on Relorum itself.
---

Relorum is a Next.js app in front of a Go API on Postgres. The web app
serves the API under `/api`, so the browser talks to one origin.

Setup, checks and conventions are in
[CONTRIBUTING.md](https://github.com/devnyxie/relorum/blob/main/CONTRIBUTING.md).
In short:

```bash
pnpm install
cp server/.env.example server/.env
scripts/pull-icons.sh
make dev
```

Sign in as `demo@relorum.local` / `devpassword123` to see demo data.

## This site

The documentation lives in `site/` (Astro with Starlight):

```bash
cd site && pnpm install && pnpm dev
```
