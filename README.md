# [relorum.com](https://relorum.com)

- Tracks every recurring expense — not just subscriptions, but everyday stuff too (soap, filters, skincare, your pan — everything runs out eventually)
- Log an item once, and the app learns how long it lasted; repeat a few times and it learns your real usage rate - that usage rate powers "you're about to run out" notifications

## Ideas

- **Background work** — a nightly job needs no averaging (stats are already fresh); it just scans predicted dates against today and decides who to notify. It's the only part of the system that needs a clock instead of an event, since "today is within N days of a predicted date" can go true from time passing alone

- **MCP server (free feature)** — expose expenses to an AI agent via MCP so it can:
  - Review spending and flag anomalies or price hikes
  - Suggest concrete ways to save money (downgrade tiers, switch providers, consolidate overlapping tools)
  - Detect unused subscriptions (e.g. no matching usage logged) and cancel them on request
  - Answer natural-language questions like "what am I paying for that I don't use?"
  - Let a user's own AI summarize a receipt or statement and call the MCP server to add/update items directly — no manual entry needed
  - Scope MCP tokens tightly (add/update only, not full read/export) — a leaked add-only token is an annoyance, a leaked full-access token is an incident

- **Bank sync (Enable Banking)** — connect to the user's bank via Open Banking (PSD2) so subscriptions get logged automatically, no manual entry. Covers recurring subscriptions only, not consumables — good for bootstrapping a new account, not a replacement for manual logging. Separate, opt-in feature for later
  - Free tier gets a slow refresh cadence (e.g. weekly); paid gets on-demand/daily sync
  - Check whether a given bank's API already returns spend categories (Erste does this) — could skip building our own categorization logic for those banks
  - Cache verified recipients/merchants (known subscriptions, stores) so we're not re-checking payee names every sync; needs a per-bank regex + merchant DB since payment description formats vary a lot by bank

## Subscription

Free tier or $4.99/month — keep it simple.

- MCP access is free on both tiers
- Bank sync exists on both tiers, gated by sync frequency (rare/free vs frequent/paid) rather than access
- Idea: cap free-tier history retention (e.g. rolling 30-60 days) instead of gating features outright
- Idea: an annual price alongside monthly, since that's the actual retention lever competitors like Monarch lean on

## Setup

- **Backend** — see [server/README.md](server/README.md) (Postgres via Colima, migrations).
- **Merchant places data (FSQ)** — the server auto-loads `server/db/fsq_import/fsq_places_pl.parquet` into `fsq_places` on first boot against an empty table; it never calls Foursquare itself at runtime. Extracting that parquet file from Foursquare's dataset is its own multi-step process (currently only reliable from a Linux box, not this Mac) — see [server/db/fsq_import/README.md](server/db/fsq_import/README.md).
- **Brand icons (thesvg)** — item icons pull from [glincker/thesvg](https://github.com/glincker/thesvg). One-time/occasional setup:
  1. `scripts/pull-icons.sh` — sparse-clones thesvg's icons into `public/icons/` (gitignored, only new folders are added, existing ones are left alone) and saves its raw manifest to `scripts/thesvg-icons-manifest.json`.
  2. `node scripts/build-icon-manifest.mjs` — derives the two committed, app-facing manifests from that raw pull (`lib/generated/icon-render-hints.json` for eager per-row rendering, `lib/generated/icon-catalog.json` for the lazy-loaded icon picker). Re-run this after step 1 whenever new icons are pulled.

## Useful links

- [dbdiagram.io](https://dbdiagram.io/d/6a47fa4c36d348d12063d8dc)
