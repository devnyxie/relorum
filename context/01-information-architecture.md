# Information architecture

## Before

- `/` rendered `CalendarApp` directly (or the coming-soon page, behind
  the env gate). Calendar was the app.
- `/overview` was a secondary grid/list route, reached via a
  segmented Calendar/Overview toggle at the top of the sidebar.

## After

Four persistent sidebar destinations, in nav order:

| Route | Component | Purpose |
|---|---|---|
| `/` | `HomeApp` → `HomeDashboard` | Default landing. "What's due, what am I spending." |
| `/items` | `ItemsApp` → `ItemsView` | All tracked items, grid/list/sort (renamed from `/overview`). |
| `/calendar` | `CalendarApp` → `MainCalendar` | Month/week/year calendar — same logic as before, just not the root anymore. |
| `/settings` | `SettingsApp` | New. Currently an empty "more settings are coming soon" placeholder; natural home for future prefs. (It briefly held a Home dashboard-variant switch — removed once Wallet Stack was cut, see [02-dashboard-variants.md](02-dashboard-variants.md).) |

`Sidebar` (`components/jinsei/sidebar.tsx`) now renders these four as
plain nav rows instead of a two-way toggle. Contextual content below
the nav still changes per page:

- **Calendar**: mini-calendar + Upcoming list (the widgets that used
  to always show on the app root now only make sense here).
- **Home / Items**: category filter list.
- **Settings**: nothing extra.

The sidebar's middle section was `overflow-hidden`, which silently
clipped the category list on the Calendar page once the mini-calendar
+ Upcoming list also needed room — changed to `overflow-y-auto` so it
scrolls instead of losing content.

## Why this order

Home first because it's the new default and the whole point of the
rework. Items second because it's the most-used "manage everything"
view. Calendar third — still valuable (e.g. "what's due around the
15th"), just no longer assumed to be how someone starts their day.
Settings last, standard convention.

## Shared shell pattern

Each `*-app.tsx` (`home-app.tsx`, `items-app.tsx`, `calendar-app.tsx`,
`settings-app.tsx`) owns item state via `useItems()`
(`lib/use-items.ts`) and renders `Sidebar` + its main view +
`DetailPanel` + `AddItemModal` + `CommandPalette`. This was already
the pattern for Calendar/Overview; it's now consistent across all
four, and the state logic that used to be copy-pasted between
`calendar-app.tsx` and `overview-app.tsx` (add item, log replacement,
selection, filtering) lives in one hook.
