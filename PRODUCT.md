# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Currently the founder, tracking their own recurring items day to day (dogfooding, pre-launch). The app also has a public marketing site, signup/signin, and a waitlist admin page for onboarding outside users later, but Overview and other in-app surfaces are being designed for solo personal use for now, not yet tuned for a wider audience.

## Product Purpose

Relorum tracks recurring "items" a person owns or pays for — subscriptions, obligations (bills), durable goods, and consumables — predicting when each is next due/renewing/needs restocking, and rolling them up into a monthly recurring-spend picture.

## Positioning

Unlike typical subscription trackers (digital-only, manually entered), Relorum also tracks physical recurring purchases (consumables, durables) with real stock counts, and can auto-link items to real bank transactions (via Enable Banking import) so recurrence, price, and history derive from actual payments instead of manual logging. Merchant identification is pattern-based first (server/merchants), with a Foursquare Places lookup (server/fsq) as a fallback categorizer for transactions the patterns miss.

## Operating Context

The in-app shell (behind auth) has a persistent left sidebar (brand, primary nav, category filters, search/add) plus a main content area and a right-hand item detail panel. Overview has shipped and now owns `/` (components/app/overview-app.tsx, overview-view.tsx); the old separate Home and Items pages/routes are gone — `/items` and `/overview` now redirect to `/` to keep old links working, and the old home-command-center.tsx component was removed. Current primary nav: Overview, Calendar, Expenses, Settings. Overview merges the old Home spend snapshot (stat tiles, "due soon" list, spend trend chart) with the old Items full list and by-type/cadence/category breakdown charts into one side-by-side view.

A separate `/admin` area (not part of the in-app shell/nav above) holds operator-only tooling, not end-user surfaces: waitlist management, read-only merchant-categorization review (rules live in server/merchant_categories_seed.go, changed via PR, not from the panel), reported-transaction dismissal, and dev-only debug/export downloads.

## Capabilities and Constraints

- Item types: consumable, subscription, durable, obligation (lib/domain.ts) — each has type-specific display (icons, colored accents) and behavior (stock gauges for consumable/durable, renewal-lock for subscriptions).
- Predicted-next-date logic, monthly-equivalent spend normalization, and monthly spend-by-type history already exist in lib/domain.ts and must be reused, not reimplemented.
- Items can be bank-linked (one payment_series) or category/merchant/keyword-bound; both make cadence/price/history live-derived rather than manually logged — item UI must still surface the manual "Log" action appropriately (disabled/locked states already exist).
- Selecting an item opens the shared DetailPanel (mounted once in app/(app)/layout.tsx); item click targets in any new Overview layout must call the existing onSelectItem/selectItem flow, not a new detail UI.
- Existing shared building blocks to reuse rather than re-derive: ItemIcon, ItemCard/ItemsTable/EmptyState (components/app/item-list.tsx), chart primitives in items-insights.tsx, Skeleton loading patterns per view.
- Currency formatting follows the signed-in user's `currency` field (lib/auth-context).

## Brand Commitments

Name: Relorum. Dark-first UI with a sparse, intentional single accent color (`--accent`) used for selection rings, primary actions, and small glows — not a broad palette. Existing type-per-item color coding (TYPE_META) is a binding visual convention, not decorative.

## Evidence on Hand

No user research, testimonials, or usage metrics on hand — do not fabricate any. Visual authority for now is the existing shipped Overview screen (which replaced the old Home and Items screens) plus app/globals.css tokens; no separate DESIGN.md yet.

## Product Principles

- Recurrence and money are the two things a returning user checks first — surface both without requiring a click.
- Physical and digital recurring items are first-class equals; layouts must not visually favor subscriptions over consumables/durables.
- Manual logging is a fallback, not the primary interaction, for bank-linked/bound items — the UI should read as "this updates itself" for those.
- Personal, daily-use tool for now: prioritize scanability and low friction over persuasive/marketing framing.

## Accessibility & Inclusion

No product-specific requirement established beyond standard web accessibility (keyboard nav, contrast) already implicit in the existing shadcn/Tailwind component base.
