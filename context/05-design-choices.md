# Design choices (current, as of the Home cleanup round)

A reference for the visual/interaction language actually in the code
right now — not aspirational, not a spec for something unbuilt. Update
this file when a choice below changes; don't let it drift like
[02-dashboard-variants.md](02-dashboard-variants.md) did before the
last cleanup pass.

## Inspiration, and what was actually borrowed

Apple / Vercel / Claude, but for different things:

- **Apple** — the icon-tile treatment (rounded-square, tinted,
  consistent size scale — see [03-icon-system.md](03-icon-system.md))
  and the calm, high-whitespace empty states. Not the light-by-default
  convention — explicitly skipped, see Theme below.
- **Vercel** — the Command Center dashboard shape (stat tiles + a
  scannable list + a chart), the pill-shaped segmented controls
  (density toggle, view switcher), `⌘K` as a first-class affordance.
- **Claude** — restraint: no gradients-as-decoration, no drop shadows
  except the one deliberate `--shadow-elevated` for genuinely floating
  surfaces (command palette, dialogs), type doing most of the work
  instead of chrome.

## Theme: dark-only, one palette

`app/globals.css`, `:root { color-scheme: dark; }` — no
`prefers-color-scheme` branch, no light tokens. This was an explicit
decision (asked directly, user chose dark-only) over adding a second
full palette. Effort went into refining the one palette instead —
elevation steps, not a light mode.

**Elevation ladder** (each step is a distinct token, not an opacity
trick): `--background` `#0e0e0f` → `--surface` `#141416` (sidebar,
sunken panels) → `--card` `#1c1c1f` (default surface for
cards/rows/inputs) → `--raised` `#262629` (hover/active state on top
of a card — e.g. the Wallet Stack log button before it was cut).
`--popover` currently equals `--card` (`#1c1c1f`) — dialogs don't need
their own step yet, but the token is separate so that can change
without touching every card.

**Borders**: `--border` is `rgba(255,255,255,0.07)` — barely-there,
used everywhere by default (`* { @apply border-border }` in the
`@layer base` block, so it's the implicit default, not something each
component opts into). `--border-strong`
(`rgba(255,255,255,0.14)`) exists for the rare case that needs more
separation than the ambient border gives — not yet used much, was
added for headroom.

**Accent**: one blue, `#3b82f6`, doing triple duty as `--primary`,
`--accent`, and `--ring` (focus rings). Deliberately not
differentiated — there's no case yet where "primary action" and
"accent/focus color" need to diverge.

## The four type colors

`--type-consumable` (`#22c55e`, green), `--type-subscription`
(`#818cf8`, indigo), `--type-durable` (`#f97316`, orange),
`--type-obligation` (`#ec4899`, pink) — pre-existing, from before this
redesign, kept as-is because they were already doing real work:
color-coding by `ItemType` shows up as small dots (Upcoming list,
calendar day cells), pill badges (`TypePill` in `items-view.tsx`), and
as the tint behind an item's icon tile when it falls back past the
brand tier (see below). Colors are referenced via CSS custom
properties (`TYPE_META[type].colorVar`) rather than hardcoded hex, so
`color-mix(in oklab, ...)` can derive tints/borders from them at
render time instead of a second hardcoded "light version" of each
color.

## Icon tiles

Every item gets a rounded-square tile (`components/jinsei/item-icon.tsx`),
sized on a `sm | md | lg | xl` scale (24px → 64px), used identically
in the sidebar, Items grid/list, Home due-soon list, `DetailPanel`
header, command palette, and the Add Item modal's live preview — one
component, one place to change the treatment everywhere. Two
backgrounds depending on what resolved:
- **Brand match** (a real logo from `@icons-pack/react-simple-icons`):
  neutral `var(--card)` background, logo rendered in its own official
  color (`color="default"`) — tinting a brand logo would look wrong,
  so it doesn't get the type-color treatment.
- **Everything else** (keyword/category/type fallback,
  `lucide-react` icons): background is `color-mix(in oklab,
  <type-color> 16%, transparent)`, icon drawn in the solid type color.
  Full resolution chain is in [03-icon-system.md](03-icon-system.md).

## Typography

`Inter` (`--font-sans`, via `next/font/google`) for everything, `Geist
Mono` (`--font-mono`) reserved for tabular/numeric contexts (not
actually applied anywhere as of this writing — declared, unused). No
type scale file — sizes are picked ad hoc per component in the
11–22px range and have stayed consistent by convention rather than
tokens:
- `10–11px` uppercase tracked-wide labels (section headers like
  "DUE SOON", "CATEGORIES", table column heads)
- `12–13px` body text, list rows, buttons
- `15–16px` component headers (`DetailPanel` item name)
- `18px` page titles (the `<h1>` in each `*-app.tsx` main view)
- `22px` stat tile values (`HomeCommandCenter`) — the one place text
  is genuinely large, deliberately, since those numbers are the point
  of the screen

Worth turning into real `--text-*` tokens if the size list keeps
growing ad hoc; not done yet because it hasn't caused a visible
inconsistency.

## Radius and spacing

Four radius steps (`--radius-sm` 4px, `md` 6px, `lg` 8px, `xl` 10px).
Rough convention, not strictly enforced: `sm`/`md` for controls
(buttons, inputs, small icon tiles), `lg` for cards and larger icon
tiles, `xl` for icon tiles at `lg`/`xl` size and for floating surfaces
(command palette, add-item modal, stat tiles, roadmap-style cards).
Spacing follows Tailwind's default scale directly — no custom spacing
tokens — with `p-4`/`p-6`/`gap-3` as the recurring rhythm for panels
vs. page padding vs. tight lists respectively.

## Motion

`motion` (the Framer Motion successor package) is used for two
distinct things, kept deliberately separate:
- **Reveals**: the `FadeUp` pattern in `coming-soon.tsx` (opacity +
  16px y-offset, staggered delays) — used only on the marketing page
  so far.
- **Data**: `AnimatedChart` (`components/abui/animatedChart.tsx`) —
  spring-based bar-height animation, re-triggered on data change via a
  signature comparison, not on every render.

Interaction-driven motion (drag-to-cycle) was built once, for Wallet
Stack, and removed with it — there's currently no drag/gesture
interaction left in the app. If one gets added again, `motion`'s
`drag`/`dragConstraints`/`onDragEnd` is the established pattern to
reach for (see git history on the deleted `home-wallet-stack.tsx` for
the exact shape).

## Recurring component conventions

- **Empty states**: centered icon-in-a-circle (`Repeat`, `h-12 w-12`
  bordered circle) + one line of muted text + a single CTA button.
  Duplicated per view (`ItemsView`, `MainCalendar`, `HomeCommandCenter`)
  rather than extracted — three call sites with nearly-identical JSX
  but different copy; hasn't hit the threshold where extracting a
  shared `<EmptyState>` pays for itself yet.
- **Segmented pill controls**: `rounded-full border border-border p-0.5`
  wrapper, `rounded-full` (or `rounded-[5px]` for the squarer sidebar
  nav variant) active/inactive children — used for density toggles,
  view switchers, and the old Home-variant picker (Settings, now
  removed). One visual pattern, several independent implementations
  rather than a shared component — same tradeoff as empty states.
- **Stat tiles**: bordered `rounded-xl` card, uppercase faint label on
  top, large tabular-nums value below. Only one place uses this today
  (`HomeCommandCenter`), but it's the template for eventual metrics
  elsewhere.

## Deliberately deferred

- **Light theme** — see Theme above; explicit no-for-now.
- **A real typography/spacing token system** — currently convention,
  not enforced. Fine at the current component count.
- **A type-scale/animation for the waiting page's upcoming rebuild**
  (screenshot showcase, roadmap cards, waitlist form) — not designed
  yet; when that work happens it should reuse everything on this page
  rather than introduce a second visual language for marketing vs.
  app, the way `coming-soon.tsx` already reuses the app's color
  tokens and the `FadeUp` motion pattern.
