# Waiting page rebuild + waitlist backend

Section 3 of the follow-up round (see [00-overview.md](00-overview.md)),
now complete. `components/marketing/coming-soon.tsx` went from a static
hero + feature grid + "no signup yet" placeholder to a real pre-launch
landing page with a working waitlist.

## What was added, top to bottom

- **Nav**: a "Contact" button (`mailto:hello@jinseiloop.com`, no subject
  — deliberately generic so it covers propositions/sponsorship/questions,
  not narrowly "sponsor"). Footer keeps the plain visible email text too,
  as the second always-there way to reach out.
- **Screenshot showcase** (`components/marketing/screenshot-showcase.tsx`),
  right after the hero: real screenshots of Home and Calendar (captured
  from the actual running app via Playwright, saved to
  `public/screenshots/{home,calendar}.png`), presented as two overlapping
  faux-browser-chrome cards (traffic-light dots, `--shadow-elevated`).
  The front card (Home) tilts toward the cursor via `motion`
  `useMotionValue`/`useSpring` mapped from mouse position within the
  container — resets to flat on mouse-leave. The back card (Calendar) is
  static, rotated, offset, dimmed.
- **Feature grid**: unchanged.
- **"What's next" roadmap** (`components/marketing/roadmap-section.tsx`):
  three cards surfacing the `README.md` Ideas section (background
  run-out notifications, MCP/AI insights, Enable Banking sync), each
  with a "Planned" badge so it reads as roadmap, not as something live.
- **Waitlist form** (`components/marketing/waitlist-form.tsx`): shadcn
  `Input` + `Button` (added via `npx shadcn add input sonner` — `input`
  wasn't scaffolded before this). Submits to
  `${NEXT_PUBLIC_API_URL}/waitlist`; success shows a `sonner` toast
  ("You're on the list"); if `NEXT_PUBLIC_API_URL` is unset, or the
  request fails for any reason, it falls back to opening a pre-filled
  `mailto:hello@jinseiloop.com` draft with its own toast ("we'll add you
  by hand") — the form never dead-ends. `<Toaster theme="dark" />` lives
  once, globally, in `app/layout.tsx` (forced dark since the app has no
  light theme — see [05-design-choices.md](05-design-choices.md)).

## The waitlist backend

The user wanted the waitlist on its own separate, small, persistent DB
— not the main Postgres (`users`, unrelated/pre-existing) — wired into
docker-compose so nothing extra is needed to deploy it.

- **`server/waitlist.go`**: SQLite via `modernc.org/sqlite` (pure Go, no
  CGO — matters for the Alpine build). One file
  (`WAITLIST_DB_PATH`, defaults to `data/waitlist.db` for local dev),
  one table (`waitlist_emails`, created with `CREATE TABLE IF NOT
  EXISTS` on startup — no goose migration pipeline for something this
  small). `POST /waitlist` validates, inserts, and treats a duplicate
  email as success ("already on the list") rather than an error.
- **`server/main.go`**: two real changes beyond registering the route.
  (1) CORS had to be registered globally (`e.Use(middleware.CORS("*"))`)
  rather than per-route — Echo v5's built-in OPTIONS preflight handler
  runs outside a route's own middleware chain, so a per-route
  `middleware.CORS()` silently never fires for preflight. Confirmed by
  testing both ways. (2) **Postgres is now optional at startup.**
  `(a *App).init()` had two pre-existing `panic(err)` calls (dialect
  set / migrate failure) that bypassed error handling entirely — because
  `sql.Open` doesn't connect eagerly, those panics were the *only* place
  a bad Postgres connection actually surfaced, and `panic` inside
  `init()` crashed the whole process before `main()`'s own error
  handling ever got a chance to run. Changed both to `return err`;
  `main()` now logs a warning and skips registering `/users` (leaving
  `a.DB` nil) instead of `log.Fatal`-ing. This wasn't optional busywork
  — it's the actual mechanism that makes the waitlist independent of
  Postgres like the user asked; without it, `api` couldn't start at all
  in an environment with no Postgres configured, which defeats the
  point of a "separate, small" store. Verified both paths (no Postgres
  reachable → server runs, `/waitlist` works, `/users` 404s cleanly
  instead of crashing; Postgres reachable → identical to before).
- **`server/Dockerfile`** (new, the server had none before) — multi-stage
  Go build, `CGO_ENABLED=0`, alpine runtime with `ca-certificates`. Built
  and run standalone against the real local Postgres container to
  confirm it connects, and against no Postgres to confirm it degrades
  gracefully. Volume-mounted the SQLite path and confirmed data survives
  a container restart.
- **Root `docker-compose.yml`**: new `api` service (`build: ./server`,
  port `8080:8080`, named volume `waitlist_data:/data`, Postgres env
  vars now optional/unset-safe) alongside the existing `app` service.
  `server/docker-compose.yml` (the Postgres-for-`users` one) is
  untouched — separate, pre-existing concern, not part of this feature.
- **Root `Dockerfile`**: added `ARG`/`ENV NEXT_PUBLIC_API_URL` before
  `pnpm build`, and `docker-compose.yml`'s `app.build.args` threads a
  compose-level env var through to it. Necessary because `NEXT_PUBLIC_*`
  vars are inlined into the client bundle at *build* time — the browser
  calls the API directly, this container never proxies it — so a
  runtime-only `ENV` would never reach the code that needs it. Verified
  by grepping the built container's static chunks for the URL after a
  real build.

## Two unrelated pre-existing issues, fixed because they blocked verification

Neither of these was caused by this work, but both blocked actually
running `docker-compose build` to verify the `api` service, so they got
fixed rather than worked around:

1. Root `Dockerfile`'s `COPY .env* ./` fails outright on a checkout with
   zero root `.env` files (Docker's wildcard `COPY` requires ≥1 match).
   Not changed in the Dockerfile itself — it's environment-dependent,
   not code-dependent, and presumably never bit the user because their
   real deploy environment always has a real `.env` present. Worked
   around locally with a throwaway empty `.env` (gitignored, not
   committed) purely to get `docker-compose build` running for
   verification.
2. `pnpm build` failed inside the Docker `RUN` step (no TTY) because
   pnpm's dependency-status check wants an interactive confirmation to
   purge `node_modules`. Fixed for real, in the Dockerfile, with
   `ENV CI=true` — the exact fix pnpm's own error message suggests, and
   a completely standard thing to set in a Docker build regardless of
   this feature.

## Verified end-to-end

Real browser (Playwright) → containerized `app` (waiting page, built
with `NEXT_PUBLIC_API_URL=http://localhost:8080`) → containerized `api`
→ SQLite file in a named volume. Submit → success toast → row confirmed
in the database. Stopped `api`, submitted again → mailto-fallback toast,
no crash, no dead-end. Restarted `api` mid-session → previously-added
email still recognized as a duplicate → volume persistence confirmed.
