---
title: What Relorum is
description: A self-hosted money dashboard that keeps itself up to date.
---

Relorum shows your money at a glance: balances across your banks, what's
coming out this month, and what's about to run out. You run it on your own
machine, and it reads your bank accounts through Open Banking.

It's built for checking in, not for bookkeeping. Open it, see where you
stand, close it. The work that usually makes that possible (fetching
transactions, sorting them into categories, spotting recurring payments,
converting currencies) happens on its own in the background.

## What you get

- **One screen for the everyday questions.** How much is there, what's
  committed for the rest of the month, what's left to spend. It loads
  instantly and installs to your phone's home screen.
- **Banks read for you.** Up to four times a day, within what PSD2 allows
  without you present, and again whenever you open the app.
- **Recurring payments found automatically.** Subscriptions, rent, bills and
  salary are recognized from your history; you confirm which to follow.
- **Things that run out.** Contact lenses, filters, coffee: Relorum predicts
  the next purchase from how often you've bought them.
- **More than one person.** Invite the people you live with; everyone gets
  their own account on the same instance.

## What it isn't

- **Not a budgeting app.** There are no envelopes to fill in or categories
  to balance. Relorum describes what happens; it doesn't ask you to plan it.
- **Not a hosted service.** There's no relorum.com account. You run it, and
  your data stays in your database.
- **Not worldwide.** Bank sync covers banks in the EU and EEA through
  [Enable Banking](https://enablebanking.com). Without it, Relorum still
  works with accounts you keep by hand: you log what you spend, or update
  the balance now and then.

## What it takes

- A computer that stays on: a home server, a NAS, a Raspberry Pi 4 or newer,
  or a small VPS. Relorum needs about 300 MB of memory.
- Docker with Compose.
- About 20 minutes to [get Enable Banking access](../enable-banking/) for
  your own accounts. It's free for personal use.
- Every 90 to 180 days, depending on your bank, about a minute to renew
  each bank's access. Relorum tells you when.

Ready? [Install it](../install/).
