# File-by-file map

## New

| File | Purpose |
|---|---|
| `lib/use-items.ts` | Shared item state (add/log/select/filter), extracted from the duplication between the old `calendar-app.tsx` and `overview-app.tsx`. Used by all four `*-app.tsx` shells. |
| `lib/icon-map.ts` | Brand/keyword/category/type icon resolution chain — see [03-icon-system.md](03-icon-system.md). |
| `components/jinsei/item-icon.tsx` | The one reusable icon tile, used everywhere an item is shown. |
| `components/jinsei/command-palette.tsx` | ⌘K / Ctrl+K palette — search items, jump to a section, add item. Built on `@base-ui/react`'s `Dialog`. |
| `components/jinsei/home-app.tsx` | Home route shell. |
| `components/jinsei/home-dashboard.tsx` | Computes shared Home stats, renders `HomeCommandCenter`. |
| `components/jinsei/home-command-center.tsx` | The Home layout (only one now — see below). |
| `components/jinsei/items-app.tsx` | Items route shell (was `overview-app.tsx`). |
| `components/jinsei/items-view.tsx` | Items grid/list/sort view (was `overview.tsx`), now using `ItemIcon`. |
| `components/jinsei/settings-app.tsx` | Settings route — currently an empty placeholder. |
| `app/calendar/page.tsx`, `app/items/page.tsx`, `app/settings/page.tsx` | New routes. |

## Modified

| File | Change |
|---|---|
| `app/page.tsx` | Renders `HomeApp` instead of `CalendarApp`. `COMING_SOON` gate untouched. |
| `app/globals.css` | Added elevation tokens (`--raised`, `--border-strong`, `--shadow-elevated`) for hover/card states. Still dark-only, no light theme. |
| `components/jinsei/sidebar.tsx` | Rewritten: four nav rows instead of the Calendar/Overview toggle; contextual widgets per page; ⌘K search row; fixed a pre-existing overflow-clip bug (`overflow-hidden` → `overflow-y-auto`). |
| `components/jinsei/calendar-app.tsx` | Now uses `useItems()` + `useCommandPalette()` instead of its own duplicated state logic. |
| `components/jinsei/detail-panel.tsx` | Uses `ItemIcon` instead of a local `TYPE_ICON` map. |
| `components/jinsei/add-item-modal.tsx` | Added a live `ItemIcon` preview next to the Name field as you type. |
| `package.json` | Added `@icons-pack/react-simple-icons`. |

## Deleted (confirmed dead — grepped for references before removing)

| File | Why |
|---|---|
| `components/jinsei/gallery-view.tsx` | Byte-for-byte duplicate of the old `overview.tsx`, never imported anywhere. |
| `components/jinsei/jinsei-app.tsx` | Pre-split unified app shell (`destination`/`onDestination` props), superseded by the per-route `*-app.tsx` shells; never imported anywhere. |
| `components/jinsei/overview-app.tsx`, `components/jinsei/overview.tsx` | Superseded by `items-app.tsx` / `items-view.tsx`. |
| `app/overview/page.tsx` | Route moved to `app/items/page.tsx`. |

**Follow-up round** — deleted after the user compared both Home variants live and picked Command Center (grepped for references first, same as above):

| File | Why |
|---|---|
| `components/jinsei/home-wallet-stack.tsx` | Wallet Stack variant, not picked. See [02-dashboard-variants.md](02-dashboard-variants.md). |
| `lib/dashboard-variant.ts` | The variant switcher (`useHomeVariant()`) — nothing left to switch between. |

## Untouched by design

- `components/marketing/coming-soon.tsx` — the waiting page. Not opened, not edited.
- `components/jinsei/main-calendar.tsx`, `month-view.tsx`, `week-view.tsx`, `year-view.tsx`, `day-popover.tsx`, `mini-calendar.tsx` — calendar rendering logic. Moved to a new route, not rewritten; still use `TYPE_META` dots rather than `ItemIcon` tiles (a full icon tile would be too heavy for a dense day cell).
- `lib/jinsei.ts` — data model and seed data unchanged.
- `server/` — Go backend untouched; frontend still runs entirely on mock data.
