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
> names and categories come from Polish transactions, so spending in other
> countries is recognised less often for now. Improving that for more
> countries is very welcome.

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
