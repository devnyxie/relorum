# Relorum

**Your money at a glance, without opening your bank's app.**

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

Relorum works with banks in the EU and EEA that Enable Banking supports.
Connecting them needs a free Enable Banking account for personal use; the
[setup guide](https://devnyxie.github.io/relorum/docs/enable-banking/) walks through it
in about 20 minutes.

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

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md).
