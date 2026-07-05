# [jinseiloop.com](https://jinseiloop.com)

Track every recurring expense - not just subscriptions, but the everyday stuff too. Hand soap, water filters, skincare, even your pan: everything runs out or wears out eventually.
Don't know how fast something gets used up? Log it once, and the app tracks how long it actually lasted. Do that a few times and it learns your real usage rate, which is what eventually powers smart "you're about to run out" notifications.

## Useful links

- [dbdiagram.io](https://dbdiagram.io/d/6a47fa4c36d348d12063d8dc)

## Technical overview

### Stack

- **Backend**: Go, chi (routing), sqlc (typed hand-written SQL, no ORM), Postgres, goose/golang-migrate for migrations
- **Background work**: a single scheduled job (`river`) for time-based checks; everything else is synchronous, triggered by the write that causes it
- **Frontend**: React + Vite + TypeScript, Tailwind, Shadcn Ecosystem, TanStack Query
- **Hosting**: self-hosted on a home server for now — no cloud spend

### Background Work: The one thing that's actually scheduled

A nightly job does **no averaging** — stats are always already fresh by the time it runs. It just scans predicted dates against today's date and decides who to notify. This is the only piece of the system that needs a clock instead of an event, since "today is now within N days of a predicted date" can become true purely from time passing, with no new write to hang the check off of.

### Image/logo resolution

Shared priority chain (`resolveItemVisual`): custom upload → catalog-scraped image → Unsplash suggestion (consumable/durable only, server-side cached by search term) → logo.dev for subscriptions → category icon fallback. Never a broken image — every step falls through gracefully on error.

### Cost status

Everything above runs on local compute and cached/free-tier external calls (Unsplash cache + logo.dev free tier) — there is currently no feature with an unavoidable per-user recurring cost, so there is nothing to paywall yet. Monetization is deliberately reserved for future additions - e.g. AI features, layered on top of this free foundation - not retrofitted onto it.

## Planned: automatic bank sync (via Enable Banking)

The manual-logging model above works, but the biggest lever for making
"track every recurring expense" actually true — without the user typing
anything — is connecting directly to their bank via Open Banking (PSD2).

**Provider: [Enable Banking](https://enablebanking.com/)** — pan-European
AIS, self-serve, no sales call required to start. Picked over Plaid
because Plaid builds bank integrations market-by-market on its own
commercial priority, and hasn't prioritized Central/Eastern Europe —
PSD2/PolishAPI-based aggregators instead cover any regulated EU bank by
law, not by business decision.

## UI Samples

<img width="1280" height="577" alt="image" src="https://github.com/user-attachments/assets/f460931e-f814-4fa9-abff-5333fa0e0edf" />
<img width="1280" height="577" alt="image" src="https://github.com/user-attachments/assets/98bac6dc-656f-4670-aa54-a6afa1fb2e42" />
<img width="1280" height="577" alt="image" src="https://github.com/user-attachments/assets/037b2066-13bb-4996-994e-b8e0df5e3f80" />
<img width="1280" height="577" alt="image" src="https://github.com/user-attachments/assets/3cb06752-765d-4a2b-a64a-1e0521e39a88" />
