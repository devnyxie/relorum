# Frontend rethink — overview

## Goal

Move the app off a calendar-as-home-screen structure into a proper
Home dashboard, with Calendar demoted to one tab among several. Bring
the visual language closer to Apple/Vercel/Claude: minimal, dark,
generous whitespace, real icons (brand logos where possible) instead
of generic glyphs.

## Constraints

- `components/marketing/coming-soon.tsx` and the `COMING_SOON` gate in
  `app/page.tsx` are untouched — that's the pre-launch waiting page.
- Frontend-only. The Go backend (`server/`) isn't wired up; everything
  still runs on the seeded mock data in `lib/jinsei.ts`.
- Pre-launch, no live users — free to rename routes/files without
  migration concerns.

## What changed

- Information architecture: Home / Items / Calendar / Settings as four
  sidebar tabs instead of a Calendar/Overview toggle with Calendar as
  the app root. See [01-information-architecture.md](01-information-architecture.md).
- New Home dashboard. Two variants (Command Center, Wallet Stack) were
  built and shipped live so the user could compare them in the actual
  app; after trying both, Command Center won and Wallet Stack was
  deleted in a follow-up pass. See [02-dashboard-variants.md](02-dashboard-variants.md).
- Static curated icon system (brand logos + category/keyword fallback)
  — see [03-icon-system.md](03-icon-system.md).
- Full file-by-file map of new/modified/deleted — see
  [04-component-map.md](04-component-map.md).
- Design language reference (palette/tokens, typography, motion,
  recurring component patterns, what's deliberately deferred) — see
  [05-design-choices.md](05-design-choices.md).

## What stayed

- Dark-only palette (refined, not replaced — see the elevation tokens
  added to `app/globals.css`).
- The calendar's own view logic (month/week/year grids, day popover) —
  moved to `/calendar`, restyled to match the new shell, but the
  underlying rendering logic is untouched.
- Mock data model in `lib/jinsei.ts` — item types, categories, seed
  data all unchanged.

## Things that came up mid-build worth remembering

- This directory started life as `.log/` (per the original request)
  with a matching `.gitignore` entry staged before work even started.
  It's since been renamed to `context/` and committed for real (see
  `feat: redesign`, `65783da`) — no longer gitignored. Worth knowing
  if an older note or plan file still says `.log/`: that's just this
  directory under its old name, not a separate/lost location.
- `README.md` has an uncommitted draft (visible via `git diff`) that
  sketched a `resolveItemVisual` priority chain — custom image →
  catalog-scraped image → Unsplash → logo.dev → category icon. That's
  a richer, live version of what `lib/icon-map.ts` does statically now.
  Not built this round (explicit choice — static set, no API keys) but
  worth resurrecting once the backend/catalog exists. See
  [03-icon-system.md](03-icon-system.md) for the upgrade path.
- Two components were confirmed byte-for-byte dead (unreferenced by
  any route) and deleted: `gallery-view.tsx` (identical duplicate of
  the old `overview.tsx`) and `jinsei-app.tsx` (pre-split unified app
  shell, superseded by the per-route `*-app.tsx` shells).

## Follow-up round: waiting page + Home cleanup

A second pass, still in progress:

1. **Wallet Stack removed** — done. `home-wallet-stack.tsx` and
   `lib/dashboard-variant.ts` (the variant switcher) are deleted;
   `HomeDashboard` renders `HomeCommandCenter` directly; `SettingsApp`
   no longer has anything to show, so it's a placeholder for now. See
   [02-dashboard-variants.md](02-dashboard-variants.md).
2. **The waiting page is now in scope** (it was explicitly off-limits
   in the first round) — not started yet. Plan: a working waitlist
   form backed by a new small SQLite-based endpoint on the Go server
   (separate from the main Postgres `users` DB), a visible
   contact/sponsor CTA, the README roadmap ideas surfaced as an
   upcoming-features section, and framed real screenshots of Home +
   Calendar. Full plan lives at
   `~/.claude/plans/i-want-you-to-sunny-gizmo.md` (outside the repo)
   — check its "Progress (resume point)" section for exactly what's
   done vs. outstanding before continuing this work.
