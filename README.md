<div align="center">

<img src=".github/assets/banner-web.jpg" alt="Relorum: your money at a glance. A self-hosted dashboard for your banks, bills and spending." width="100%">

<br><br>

[![CI](https://github.com/devnyxie/relorum/actions/workflows/ci.yml/badge.svg)](https://github.com/devnyxie/relorum/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/devnyxie/relorum?style=flat&color=2563eb)](https://github.com/devnyxie/relorum/releases)
[![Docs](https://img.shields.io/badge/docs-relorum.com-c2410c?style=flat)](https://relorum.com/docs/)
[![Self-hosted](https://img.shields.io/badge/self--hosted-Docker%20Compose-2496ED?style=flat&logo=docker&logoColor=white)](https://relorum.com/docs/install/)
<br>
[![Go](https://img.shields.io/badge/Go-1.26-00ADD8?style=flat&logo=go&logoColor=white)](server/)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat&logo=nextdotjs&logoColor=white)](app/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-4169E1?style=flat&logo=postgresql&logoColor=white)](docker-compose.yml)
[![Open Banking](https://img.shields.io/badge/Open%20Banking-PSD2-0f766e?style=flat)](https://relorum.com/docs/install/#bank-access)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-a855f7?style=flat)](LICENSE)

</div>

<br>

Relorum is a self-hosted money dashboard for you and the people you live with.
It reads your bank accounts through Open Banking (PSD2, via
[Enable Banking](https://enablebanking.com)), keeps itself up to date in the
background, and answers the everyday questions in one look: how much is
there, what's coming out this month, and what's left to spend.

- **Glance.** Balances across banks and currencies, upcoming bills and what's
  free until payday, on one screen that loads in under a second. Installable
  on your phone.
- **Runs itself.** Banks are read up to four times a day, as PSD2 allows.
  Payments are categorized, recurring ones are recognized, and exchange
  rates fetch themselves.
- **Things that run out.** Subscriptions and bills, plus the physical stuff
  (filters, contact lenses, coffee), predicted from your own history.
- **Cash too.** Keep any account by hand: log what you spend, or update the
  balance now and then.
- **Wishlist.** Note what you want and see when it fits; set money aside
  for it and auto-save toward it each month.
- **Yours.** Your data stays in your Postgres. No accounts with us, no
  analytics, no subscription. Apart from talking to your banks and fetching
  exchange rates, everything runs on your own server.

How syncing, categories, recurring payments and payday work is explained in
the [docs](https://relorum.com/docs/how-sync-works/).

<img src=".github/assets/banner-mobile.jpg" alt="In your pocket: install Relorum on your phone like an app, with balances, bills due and what's left until payday." width="100%">

## Supported banks

Relorum connects to banks in the EU, Iceland, Liechtenstein, Norway and the
UK through [Enable Banking](https://enablebanking.com/open-banking-apis),
free for personal use. Anywhere else, or for cash, keep accounts by hand.

> [!WARNING]
> Relorum is built and used daily with a Polish bank (Erste Bank Polska).
> Banks elsewhere connect the same way but haven't been tried yet, and
> categories are weaker outside Poland: big brands are recognized, local
> shops less so. For personal use, Czechia and the UK currently have only
> Revolut. Using another bank? An [issue](https://github.com/devnyxie/relorum/issues)
> with an anonymized payment description or two helps.

## Install

Relorum runs on your own machine with Docker Compose. The
[install guide](https://relorum.com/docs/install/) takes you through it,
bank access included. Connecting a bank needs an HTTPS address; without
one, Relorum works with accounts you keep by hand.

Running it: [updating](https://relorum.com/docs/updating/) ·
[backups](https://relorum.com/docs/backups/) ·
[configuration](https://relorum.com/docs/configuration/) ·
[troubleshooting](https://relorum.com/docs/troubleshooting/)

## Security

Relorum reads bank accounts, so please report vulnerabilities privately
through [security advisories](https://github.com/devnyxie/relorum/security/advisories/new),
not in a public issue.

## License

[AGPL-3.0](LICENSE). Use it, change it and share it freely; if you run a
modified version for other people, share your changes with them too.
