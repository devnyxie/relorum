---
title: Install
description: Run Relorum with Docker Compose.
---

Relorum runs as three containers: the web app, the API and a Postgres
database. Only the web app is exposed.

## 1. Get the files

```bash
mkdir relorum && cd relorum
mkdir secrets
curl -fsSLO https://raw.githubusercontent.com/devnyxie/relorum/main/docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/devnyxie/relorum/main/.env.example -o .env
```

## 2. Configure

Open `.env` and set two values:

```bash
# The address you'll open Relorum at, exactly, without a trailing slash.
PUBLIC_URL=https://money.example.com
# A long random string. Generate one with: openssl rand -hex 24
POSTGRES_PASSWORD=
```

`PUBLIC_URL` matters: your bank and sign-in providers redirect back to it,
so it must be the address you actually use. To try Relorum on the same
machine first, keep `http://localhost:3000`. If you change `PORT`, change
the port in `PUBLIC_URL` to match.

Everything else in `.env` is optional and described in
[Configuration](../configuration/).

## 3. Start it

```bash
docker compose up -d
```

The first start downloads the images and creates the database, which takes
a minute. Check that all three containers are healthy:

```bash
docker compose ps
```

## 4. Create your account

Open your `PUBLIC_URL`. The first account created becomes the instance's
**owner**: it can invite other people and see the instance's settings.
Nobody else can sign up without an invite from you.

## Next

- [Connect your bank](../enable-banking/). Without it, Relorum works with
  items and accounts you enter yourself.
- Reaching it from your phone outside home needs HTTPS: see
  [HTTPS and remote access](../https/).
