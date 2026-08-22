# [jinseiloop.com](https://jinseiloop.com)

- Tracks every recurring expense — not just subscriptions, but everyday stuff too (soap, filters, skincare, your pan — everything runs out eventually)
- Log an item once, and the app learns how long it lasted; repeat a few times and it learns your real usage rate
- That usage rate powers "you're about to run out" notifications

## Useful links

- [dbdiagram.io](https://dbdiagram.io/d/6a47fa4c36d348d12063d8dc)

## Ideas

- **Background work** — a nightly job needs no averaging (stats are already fresh); it just scans predicted dates against today and decides who to notify. It's the only part of the system that needs a clock instead of an event, since "today is within N days of a predicted date" can go true from time passing alone
- **MCP server** — expose expenses to an AI agent via MCP so it can:
  - Review spending and flag anomalies or price hikes
  - Suggest concrete ways to save money (downgrade tiers, switch providers, consolidate overlapping tools)
  - Detect unused subscriptions (e.g. no matching usage logged) and cancel them on request
  - Answer natural-language questions like "what am I paying for that I don't use?"
- **Bank sync (Enable Banking)** — connect to the user's bank via Open Banking (PSD2) so subscriptions get logged automatically, no manual entry. Covers recurring subscriptions only, not consumables — good for bootstrapping a new account, not a replacement for manual logging. Separate, opt-in feature for later

## Subscription

Free Tier or 4.99$ per month - we keep it simple.
