---
title: Troubleshooting
description: Fixes for common problems.
---

Start with the logs: `docker compose logs api --tail 100`.

## A container keeps restarting

- **`api`:** usually the database. Check that `POSTGRES_PASSWORD` in `.env`
  is the one the database was created with.
- **`web`:** it waits for `api` to be healthy; fix that first.

## Signing in doesn't stick

Sessions are cookies for `PUBLIC_URL`. If you open Relorum at a different
address than `PUBLIC_URL`, or `PUBLIC_URL` starts with `https://` while you
browse over plain HTTP, the browser drops the cookie. Make them match.

## Connecting a bank fails

- **"Redirect URL not allowed" at Enable Banking:** the application's
  redirect URL must be exactly `PUBLIC_URL` + `/api/bank/callback`.
- **Bank sync is off in Settings › Instance › Status:** check
  `ENABLE_BANKING_APP_ID`, and that `secrets/enablebanking.pem` exists and
  belongs to that application.
- **An account is missing:** in restricted mode, only accounts linked in the
  Enable Banking control panel can be read. Link it there, then renew the
  bank in Relorum.

## A bank stopped updating

Open **Settings › Banks & accounts**. An expired connection shows
**Renew**. If it shows an error instead, press **Sync now** and check the
API logs for what the bank answered.

## Forgot a password

Without email: `docker compose exec api relorum reset-password you@example.com`.

## Still stuck?

[Open an issue](https://github.com/devnyxie/relorum/issues) with the
version (Settings › About) and the relevant log lines. Remove amounts,
names and account numbers first.
