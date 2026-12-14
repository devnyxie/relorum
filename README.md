<div align="center">

<img src=".github/assets/banner.jpg" alt="Relorum: your money at a glance. A self-hosted dashboard for your banks, bills and spending." width="100%">

<br><br>

[![CI](https://github.com/devnyxie/relorum/actions/workflows/ci.yml/badge.svg)](https://github.com/devnyxie/relorum/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/devnyxie/relorum?style=flat&color=2563eb)](https://github.com/devnyxie/relorum/releases)
[![Docs](https://img.shields.io/badge/docs-relorum.com-c2410c?style=flat)](https://relorum.com/docs/)
[![Self-hosted](https://img.shields.io/badge/self--hosted-Docker%20Compose-2496ED?style=flat&logo=docker&logoColor=white)](https://relorum.com/docs/install/)
<br>
[![Go](https://img.shields.io/badge/Go-1.26-00ADD8?style=flat&logo=go&logoColor=white)](server/)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat&logo=nextdotjs&logoColor=white)](app/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-4169E1?style=flat&logo=postgresql&logoColor=white)](docker-compose.yml)
[![Open Banking](https://img.shields.io/badge/Open%20Banking-PSD2-0f766e?style=flat)](https://relorum.com/docs/enable-banking/)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-a855f7?style=flat)](LICENSE)

</div>

<br>

Relorum is a self-hosted money dashboard for you and the people you live with.
It reads your bank accounts through Open Banking (PSD2, via
[Enable Banking](https://enablebanking.com)), keeps itself up to date in the
background, and answers the everyday questions in one look: how much is
there, what's coming out this month, and what's about to run out.

- **Glance.** Balances across banks and currencies, upcoming bills and what's
  left to spend, on one screen that loads in under a second. Installable on
  your phone.
- **Runs itself.** Banks are read up to four times a day, as PSD2 allows.
  Transactions are categorized, recurring payments are recognized, and
  exchange rates fetch themselves.
- **Things that run out.** Subscriptions and bills, plus the physical stuff
  (filters, contact lenses, coffee), predicted from your own history.
- **Yours.** Your data stays in your Postgres. No accounts with us, no
  analytics, no subscription.

## How it works

1. **Sync.** Balances and transactions come from your banks through Enable
   Banking: in the background up to four times a day, and whenever you open
   the app. Exchange rates come from the European Central Bank and the
   National Bank of Poland; each payment converts at its own day's rate.
2. **Names and categories.** Each payment is matched against a built-in
   list of merchant patterns (chains, transport, subscriptions, ...). When
   none fits, Relorum reads the payee's name and city from the bank text and
   looks them up in [place data](https://relorum.com/docs/place-data/):
   Foursquare's open list of shops and restaurants, imported per country
   with one command and searched locally. A category you set by hand always
   wins, and the owner sees everyone's corrections as suggestions for the
   built-in list.
3. **Recurring payments.** Payments to the same payee with a steady amount
   and rhythm are grouped into a series. That's how subscriptions, rent and
   loans are spotted and linked to what you track.
4. **Tracked items.** Bills and subscriptions take their next due date from
   their last payment. Things that run out learn how long they last from
   your own purchases, and the estimate sharpens with each one.
5. **Flexible.** From your income schedule, the bills due before payday and
   your usual everyday spending, Relorum projects how low your balance will
   go before money next comes in. Anything above that is yours to spend or
   save.

Apart from talking to your banks and fetching exchange rates, all of it
runs on your own server.

## Supported banks

Relorum connects to banks in all 27 EU countries, Iceland, Liechtenstein,
Norway and the UK, through Enable Banking's PSD2 connections. Check yours in
their [live list of supported banks](https://enablebanking.com/open-banking-apis).

Connecting needs a free Enable Banking account for personal use; the
[setup guide](https://relorum.com/docs/enable-banking/) walks through it
in about 20 minutes. Outside Europe, or for cash, accounts can be kept by
hand.

> [!NOTE]
> Relorum has been tested mainly with Polish banks. Its built-in merchant
> list comes from Polish transactions, and
> [place data](https://relorum.com/docs/place-data/), which recognizes local
> shops and restaurants, is published only for Poland so far. In other
> countries more payments stay uncategorized for now; adding yours is very
> welcome.

## Self-hosting

You need Docker with Compose, and an address to reach it at (a domain behind
HTTPS, or `http://localhost:3000` to try it).

```bash
mkdir relorum && cd relorum
curl -fsSLO https://raw.githubusercontent.com/devnyxie/relorum/main/docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/devnyxie/relorum/main/.env.example -o .env
# set PUBLIC_URL and POSTGRES_PASSWORD in .env
docker compose up -d
```

Open `PUBLIC_URL` and create the first account: it owns the instance and can
invite others from Settings.

Updating is `docker compose pull && docker compose up -d`; the database is
migrated on start. Back up by dumping Postgres:

```bash
docker compose exec db pg_dump -U relorum relorum > relorum-$(date +%F).sql
```

Every setting is described in [.env.example](.env.example). Forgot a password
and no email configured? `docker compose exec api relorum reset-password you@example.com`.

## Contributing

Issues and pull requests are welcome. `make dev` starts everything with demo
data, and `make check` runs what CI runs. Setup and conventions are on the
[Development](https://relorum.com/docs/development/) page.

## Security

Relorum reads bank accounts, so please report vulnerabilities privately
through [security advisories](https://github.com/devnyxie/relorum/security/advisories/new),
not in a public issue.

## License

[AGPL-3.0](LICENSE). Use it, change it and share it freely; if you run a
modified version for other people, share your changes with them too.
