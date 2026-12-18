<div align="center">

<img src=".github/assets/banner.jpg" alt="Relorum: your money at a glance. A self-hosted dashboard for your banks, bills and spending." width="100%">

<br><br>

[![Release](https://img.shields.io/github/v/release/devnyxie/relorum?style=flat&color=2563eb)](https://github.com/devnyxie/relorum/releases)
[![CI](https://github.com/devnyxie/relorum/actions/workflows/ci.yml/badge.svg)](https://github.com/devnyxie/relorum/actions/workflows/ci.yml)
[![Docs](https://img.shields.io/badge/docs-relorum.com-c2410c?style=flat)](https://relorum.com/docs/)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-a855f7?style=flat)](LICENSE)

</div>

<br>

Relorum is a self-hosted money dashboard for you and the people you live
with. It reads your bank accounts through Open Banking and answers the
everyday questions in one look: how much is there, what's coming out this
month, and what's left to spend.

- **Your banks, read for you.** Balances and transactions sync in the
  background, get categorized, and convert across currencies.
- **Bills and subscriptions, found.** Recurring payments are spotted in your
  history, and so are the things that run out, like lenses or coffee.
- **What's free until payday.** Bills due, goals and your usual spending are
  set against your next pay.
- **Cash too.** Keep any account by hand: log what you spend, or just
  update the balance.
- **Yours.** One Docker Compose stack and your own Postgres. No accounts with
  us, no analytics, no subscription.

Banks connect through [Enable Banking](https://enablebanking.com) in the EU,
EEA and UK, with a free personal account
([setup guide](https://relorum.com/docs/enable-banking/)). Relorum is tested
mostly with Polish banks so far, and its merchant data is strongest there.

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
invite others. [Configuration](https://relorum.com/docs/configuration/),
[updating](https://relorum.com/docs/updating/) and
[backups](https://relorum.com/docs/backups/) are covered in the docs.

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
