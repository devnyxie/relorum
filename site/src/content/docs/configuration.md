---
title: Configuration
description: Every setting in .env.
---

Relorum is configured in the `.env` file next to `docker-compose.yml`.
After changing it, apply with `docker compose up -d`.
**Settings › Instance › Status** shows which optional services are on.

## Required

| Setting | Meaning |
| --- | --- |
| `PUBLIC_URL` | The address you open Relorum at, exactly, without a trailing slash, e.g. `https://money.example.com`. Redirects from banks and sign-in providers come back here, and cookies are marked secure when it starts with `https://`. |
| `POSTGRES_PASSWORD` | Password for the bundled database. The database is created with it on first start; changing it later means changing it inside Postgres too. |

## General

| Setting | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | Port the web app is published on. |
| `RELORUM_VERSION` | `latest` | Image tag to run. Pin a version such as `1.2.0` to update only when you choose. |

## Bank sync

| Setting | Meaning |
| --- | --- |
| `ENABLE_BANKING_APP_ID` | Your Enable Banking application ID. Its private key goes in `secrets/enablebanking.pem`. See [Connect your bank](../enable-banking/). |
| `BANK_SYNC_BACKGROUND` | Leave empty to have banks read in the background (up to four times a day). `off` reads only when someone opens the app or presses Sync. |

## Email

Optional. With email, new accounts confirm their address and forgotten
passwords are reset by email. Without it, accounts are usable right away,
and passwords are reset with the [`reset-password` command](../commands/).

Changing an account's email (Settings › Account) follows the same split:

- **With email**, a code goes to the new address and nothing changes until
  it's entered there. The old address then gets a notice of the change.
- **Without email**, the new address is saved straight away, because there's
  no way to prove it. Your password, or a recent sign-in, is still required.

Sign-in with Google or GitHub keeps working after a change: those logins
are tied to the provider account, not to the email address.

Use your mail provider's SMTP server, a transactional service, or a relay
on your own network.

| Setting | Meaning |
| --- | --- |
| `SMTP_HOST` | SMTP server. Leave empty to run without email. |
| `SMTP_PORT` | Usually `587`, or `465`. Defaults to `587`. |
| `SMTP_TLS` | How the connection is encrypted: `implicit`, `starttls` or `off`. Leave empty for `implicit` on port 465 and `starttls` on any other port. |
| `SMTP_USERNAME`, `SMTP_PASSWORD` | Login, if the server needs one. |
| `MAIL_FROM` | Sender, e.g. `"Relorum <relorum@example.com>"`. |

`SMTP_TLS=off` is for a relay without a certificate, such as Postfix on the
same machine or Mailpit for testing. Over an unencrypted connection, the
login is only sent to `localhost`.

After a restart, check it with **Send** under **Settings › Instance ›
Status › Test email**. If it fails, the mail server's reply shows there.

## Sign in with Google or GitHub

Optional. Each is offered on the sign-in page once both its values are set.
[Sign in with Google or GitHub](../sign-in/) walks through creating them.

| Setting | Where it comes from |
| --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | A Google Cloud OAuth client of type *Web application*, with authorized redirect URI `PUBLIC_URL` + `/api/auth/google/callback`. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | A GitHub OAuth App (Settings › Developer settings), with callback URL `PUBLIC_URL` + `/api/auth/github/callback`. |

New sign-ups through Google or GitHub still need an invite.

## Exchange rates

| Setting | Meaning |
| --- | --- |
| `FX_SYNC` | Leave empty to fetch daily reference rates from the European Central Bank and the National Bank of Poland. `off` stops fetching; conversions then use the rates already stored. |
