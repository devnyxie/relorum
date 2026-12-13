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

The landing page and documentation live in `site/`, an Astro site styled with
Tailwind. Pages are Markdown files in `site/src/content/docs/`; the sidebar
order is in `site/src/lib/nav.ts`.

```bash
cd site && pnpm install && pnpm dev
```

Search is built by Pagefind after the Astro build, so it only works on the
built site: `pnpm build && pnpm preview`.

The paintings are Claude Monet's, public domain, from the Art Institute of
Chicago's open-access collection.
