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

- **"Redirect URL not allowed" or "unsupported schema" at Enable
  Banking:** the application's redirect URL must be exactly `PUBLIC_URL` +
  `/api/bank/callback`, and start with `https://`. Without an HTTPS address,
  see [HTTPS and remote access](../https/).
- **Bank sync is off in Settings › Instance › Status:** check
  `ENABLE_BANKING_APP_ID`, and that `secrets/enablebanking.pem` exists and
  belongs to that application.
- **"Permission denied" moving the key into `secrets/`:** Docker created
  the folder when Relorum first started without it. Take it back with
  `sudo chown "$USER" secrets`.
- **An account is missing:** in restricted mode, only accounts linked in the
  Enable Banking control panel can be read. Link it there, then renew the
  bank in Relorum.

## A bank stopped updating

Open **Settings › Banks & accounts**. An expired connection shows
**Renew**. If it shows an error instead, press **Sync now** and check the
API logs for what the bank answered.

## Emails don't arrive

1. Send a test from **Settings › Instance › Status › Test email**, or run
   `docker compose exec api relorum send-test-email you@example.com`. A
   failure shows the mail server's reply.
2. Match the port to the encryption: `465` uses TLS from the start, `587`
   upgrades with STARTTLS. A relay without a certificate needs
   `SMTP_TLS=off`.
3. If the test is sent but never arrives, check spam, and that your domain's
   SPF and DKIM records allow the server in `MAIL_FROM`.

Someone stuck at "Check your email" can be let in while you fix it:
`docker compose exec api relorum verify-email them@example.com`.

## Forgot a password

Without email: `docker compose exec api relorum reset-password you@example.com`.

## Still stuck?

[Open an issue](https://github.com/devnyxie/relorum/issues) with the
version (Settings › About) and the relevant log lines. Remove amounts,
names and account numbers first.
