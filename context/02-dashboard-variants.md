# Home dashboard: variants

Three directions were sketched before building anything; the user
picked two to actually build (not just document) and see live.
**Update**: after comparing both in the running app, the user picked
Command Center outright — Wallet Stack, its component, and the
`useHomeVariant()` switcher (`lib/dashboard-variant.ts`) were deleted
in the follow-up round. `HomeDashboard` now renders `HomeCommandCenter`
unconditionally, no branching. This file is kept as-is (rather than
trimmed down) as the record of why Command Center won and what
Wallet Stack looked like, in case a card-deck-style view is worth
revisiting later.

## Shipped: Command Center (the only Home layout now)

`components/jinsei/home-command-center.tsx`. Vercel/Linear-flavored:
three stat tiles (monthly recurring spend, items tracked, due this
week), a "Due soon" list with inline Log buttons, and a spend-by-type
chart reusing the existing `AnimatedChart` component. Data-dense but
still calm — this is the safer, more scannable default, and it's
consistent with the Items page's existing power-user feel (sort,
density toggle, table view).

## Built, then cut: Wallet Stack

`components/jinsei/home-wallet-stack.tsx` (deleted). Apple
Wallet-inspired: due items rendered as a fanned card deck
(`motion`-driven drag), swipe a card away to cycle it to the back and
reveal the next one. Condensed stats (monthly spend, item count) sat
below the deck. More playful and spatial than Command Center; the
tradeoff — which is presumably why it lost — is it scans worse once
someone has 15+ items due around the same time (you're browsing one
card at a time), and it was a fair bit more animation code for less
information density.

## Documented but not built: Minimal List

Claude.ai-esque: near-zero chrome, one centered column, big type, huge
whitespace — no stat tiles or chart, just "Rent is due tomorrow" and a
plain list below it. The calmest of the three, but for a spend-tracking
app the stats arguably need to be front and center rather than tucked
away, which is why it lost out to Command Center as the default. Worth
revisiting as a third variant later if the other two feel too busy for
some users, or as a genuine "focus mode."

## How switching worked (removed)

`lib/dashboard-variant.ts` exported `useHomeVariant()`: a build-time
default via `NEXT_PUBLIC_HOME_VARIANT` env var, overridable at runtime
via `localStorage`, flipped from a toggle in Settings. All deleted —
`components/jinsei/home-dashboard.tsx` still computes the shared
derived data once (monthly spend, due-this-week count, due-soon list,
spend-by-type breakdown), it just always hands it to
`HomeCommandCenter` now instead of picking between two.
