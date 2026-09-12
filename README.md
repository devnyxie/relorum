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

## Useful links

- [dbdiagram.io](https://dbdiagram.io/d/6a47fa4c36d348d12063d8dc)
- [server/README.md](server/README.md) — backend setup (Postgres via Colima, migrations)
