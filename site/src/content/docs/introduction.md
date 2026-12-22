---
title: Introduction
description: A self-hosted money dashboard that keeps itself up to date.
---

Relorum shows your money at a glance: balances across your banks, what's
coming out this month, and what's left until payday. You run it on your
own machine, it reads your bank accounts through Open Banking, and the
people you live with can each have their own account on it.

It's built for checking in, not for bookkeeping. Fetching transactions,
sorting them into categories, spotting recurring payments and converting
currencies all happen in the background.

## What it isn't

- **Not a budgeting app.** There are no envelopes to fill or categories to
  balance. Relorum describes what happens; it doesn't ask you to plan it.
- **Not a hosted service.** There's no relorum.com account. You run it, and
  your data stays in your database.
- **Not worldwide.** Bank sync covers banks in the EU, the EEA and the UK
  through [Enable Banking](https://enablebanking.com). Anywhere else, keep
  accounts by hand: log what you spend, or update the balance now and then.

## What it takes

- A machine that stays on, with Docker and Compose: a home server, a NAS, a
  Raspberry Pi 4 or newer, or a small VPS. About 300 MB of memory.
- To connect banks: an HTTPS address, and about 20 minutes to
  [get Enable Banking access](/docs/install/#bank-access), free for
  personal use.
- Every 90 to 180 days, depending on your bank, about a minute to renew
  each bank's access. Relorum tells you when.

Ready? [Install it](/docs/install/).
