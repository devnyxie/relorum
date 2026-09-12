# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Currently the founder, tracking their own recurring items day to day (dogfooding, pre-launch). The app also has a public marketing site, signup/signin, and a waitlist admin page for onboarding outside users later, but Overview V2 and other in-app surfaces are being designed for solo personal use for now, not yet tuned for a wider audience.

## Product Purpose

Relorum tracks recurring "items" a person owns or pays for — subscriptions, obligations (bills), durable goods, and consumables — predicting when each is next due/renewing/needs restocking, and rolling them up into a monthly recurring-spend picture.

## Positioning

Unlike typical subscription trackers (digital-only, manually entered), Relorum also tracks physical recurring purchases (consumables, durables) with real stock counts, and can auto-link items to real bank transactions (via Enable Banking import + merchant pattern recognition) so recurrence, price, and history derive from actual payments instead of manual logging.

## Operating Context

The in-app shell (behind auth) has a persistent left sidebar (brand, primary nav, category filters, search/add) plus a main content area and a right-hand item detail panel. Current primary nav: Home, Items, Overview (preview), Calendar, Expenses, Settings. Home showed spend stat tiles + a "due soon" list + a spend trend chart; Items showed a browsable/sortable grid or table of all items plus stat tiles and by-type/cadence/category breakdown charts. An in-progress "Overview" page (components/app/overview-app.tsx, overview-view.tsx) already merges Home's spend snapshot with Items' full list and breakdown charts as a side-by-side comparison, but reads as cramped — dense stacked cards, small type, little breathing room.

## Capabilities and Constraints

- Item types: consumable, subscription, durable, obligation (lib/domain.ts) — each has type-specific display (icons, colored accents) and behavior (stock gauges for consumable/durable, renewal-lock for subscriptions).
- Predicted-next-date logic, monthly-equivalent spend normalization, and monthly spend-by-type history already exist in lib/domain.ts and must be reused, not reimplemented.
- Items can be bank-linked (one payment_series) or category/merchant/keyword-bound; both make cadence/price/history live-derived rather than manually logged — item UI must still surface the manual "Log" action appropriately (disabled/locked states already exist).
- Selecting an item opens the shared DetailPanel (mounted once in app/(app)/layout.tsx); item click targets in any new Overview layout must call the existing onSelectItem/selectItem flow, not a new detail UI.
- Existing shared building blocks to reuse rather than re-derive: ItemIcon, ItemCard/ItemsTable/EmptyState (components/app/item-list.tsx), chart primitives in items-insights.tsx and home-command-center.tsx, Skeleton loading patterns per view.
- Currency formatting follows the signed-in user's `currency` field (lib/auth-context).
- Decided during this build's scoping round: Home (/) and Items (/items) routes and sidebar entries stay untouched for now — this build ships the redesigned Overview page itself; consolidating nav/removing the old routes is an explicit follow-up decision, not part of this task.

## Brand Commitments

Name: Relorum. Dark-first UI with a sparse, intentional single accent color (`--accent`) used for selection rings, primary actions, and small glows — not a broad palette. Existing type-per-item color coding (TYPE_META) is a binding visual convention, not decorative.

## Evidence on Hand

No user research, testimonials, or usage metrics on hand — do not fabricate any. Visual authority for now is the existing shipped app screens (Home, Items, in-progress Overview) plus app/globals.css tokens; no separate DESIGN.md yet.

## Product Principles

- Recurrence and money are the two things a returning user checks first — surface both without requiring a click.
- Physical and digital recurring items are first-class equals; layouts must not visually favor subscriptions over consumables/durables.
- Manual logging is a fallback, not the primary interaction, for bank-linked/bound items — the UI should read as "this updates itself" for those.
- Personal, daily-use tool for now: prioritize scanability and low friction over persuasive/marketing framing.

## Accessibility & Inclusion

No product-specific requirement established beyond standard web accessibility (keyboard nav, contrast) already implicit in the existing shadcn/Tailwind component base.
