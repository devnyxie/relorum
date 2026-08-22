# Frontend rethink — overview

## Goal

Move the app off a calendar-as-home-screen structure into a proper
Home dashboard, with Calendar demoted to one tab among several. Bring
the visual language closer to Apple/Vercel/Claude: minimal, dark,
generous whitespace, real icons (brand logos where possible) instead
of generic glyphs.

## Constraints

- `components/marketing/coming-soon.tsx` and the `COMING_SOON` gate in
  `app/page.tsx` were untouched in the first round — that's the
  pre-launch waiting page. **Update**: explicitly brought into scope in
  the follow-up round — see [06-waiting-page.md](06-waiting-page.md).
- Frontend-only, originally. The Go backend (`server/`) wasn't wired up
  at first; everything ran on the seeded mock data in `lib/jinsei.ts`.
  **Update**: the follow-up round did wire up a real (small, separate)
  piece of the backend — the waitlist endpoint — see
  [06-waiting-page.md](06-waiting-page.md). The main app (Home/Items/
  Calendar/Settings) still runs entirely on mock data; only the waiting
  page talks to a real backend now.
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
- Waiting page rebuild (screenshot showcase, roadmap section, working
  waitlist form) and its backend (a small separate SQLite-backed
  endpoint on the Go server, wired into docker-compose) — see
  [06-waiting-page.md](06-waiting-page.md).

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

A second pass. Both parts are now complete:

1. **Wallet Stack removed**. `home-wallet-stack.tsx` and
   `lib/dashboard-variant.ts` (the variant switcher) are deleted;
   `HomeDashboard` renders `HomeCommandCenter` directly; `SettingsApp`
   no longer has anything to show, so it's a placeholder for now. See
   [02-dashboard-variants.md](02-dashboard-variants.md).
2. **Waiting page rebuilt**, backed by a real (small, separate) Go
   endpoint. Working waitlist form with a mailto fallback, a visible
   Contact CTA, the README roadmap ideas surfaced as an upcoming-features
   section, and framed real screenshots of Home + Calendar. See
   [06-waiting-page.md](06-waiting-page.md) for the full writeup —
   including two unrelated pre-existing Docker build issues that had to
   be fixed along the way just to verify any of this actually deploys.

The plan file this round worked from is at
`~/.claude/plans/i-want-you-to-sunny-gizmo.md` (outside the repo) if
its "Progress" section is ever worth checking against this doc.
