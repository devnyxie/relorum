---
title: Sign in with Google or GitHub
description: Let people sign in with their Google or GitHub account instead of a password.
---

Both are optional, and each takes about five minutes. Once a provider's two
values are in `.env`, its button appears on the sign-in page and under
**Settings › Account › Sign-in**, where anyone can connect it to their
existing account.

Before you start, make sure `PUBLIC_URL` in `.env` is the address you
actually open Relorum at, e.g. `https://money.example.com`. Both providers
send people back to an address built from it, and refuse any other.

## Google

1. Open the [Google Cloud console](https://console.cloud.google.com/) and
   create a project (top bar › project picker › **New project**). Any name
   works, e.g. *Relorum*.
2. Go to **APIs & Services › OAuth consent screen** and click **Get started**.
   - **App name**: *Relorum*, and your email as the support address.
   - **Audience**: *External*.
   - Add your email as the contact address, and finish.
3. Under **Audience**, either click **Publish app**, or keep it in *Testing*
   and add the Google address of everyone who'll sign in as a **test user**.
   Relorum asks only for name and email (`openid`, `email`, `profile`), so
   publishing needs no review by Google.
4. Go to **Clients › Create client**.
   - **Application type**: *Web application*.
   - **Authorized JavaScript origins**: your `PUBLIC_URL`, e.g.
     `https://money.example.com`.
   - **Authorized redirect URIs**: `PUBLIC_URL` + `/api/auth/google/callback`,
     e.g. `https://money.example.com/api/auth/google/callback`.
5. Click **Create** and copy the client ID and secret into `.env`:

   ```bash
   GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=GOCSPX-...
   ```

Google can take a few minutes to apply a new redirect URI.

## GitHub

1. On GitHub, open **Settings › Developer settings › OAuth Apps** and click
   **New OAuth App** (or go to
   [github.com/settings/applications/new](https://github.com/settings/applications/new)).
2. Fill in:
   - **Application name**: *Relorum*.
   - **Homepage URL**: your `PUBLIC_URL`.
   - **Authorization callback URL**: `PUBLIC_URL` +
     `/api/auth/github/callback`, e.g.
     `https://money.example.com/api/auth/github/callback`.
3. Click **Register application**, then **Generate a new client secret**,
   and copy both into `.env`:

   ```bash
   GITHUB_CLIENT_ID=Ov23li...
   GITHUB_CLIENT_SECRET=...
   ```

A GitHub OAuth App has exactly one callback URL. If you move Relorum to a
new address, update it there too.

## Apply

```bash
docker compose up -d
```

**Settings › Instance › Status** shows both as configured.

## How accounts are matched

- Signing in with a provider for the first time finds the account with the
  same email address, as long as the provider has verified that address,
  and links the two. Afterwards either way in opens the same account.
- Someone without an account still needs an [invite link](../first-steps/):
  a provider sign-in never creates an account on its own.
- GitHub uses the account's primary email, which must be verified on GitHub.
- Relorum keeps only which provider account is linked. It stores no Google
  or GitHub tokens and can't act on those accounts.

## Troubleshooting

**"redirect_uri_mismatch" (Google) or "The redirect_uri is not associated
with this application" (GitHub).** The address registered with the provider
doesn't match `PUBLIC_URL` + the callback path exactly. Check `https` vs
`http`, the domain, and for a trailing slash.

**The button doesn't appear.** Both the ID and the secret must be set, and
the containers restarted with `docker compose up -d`.

**Google says access is blocked, or the app is in testing.** Publish the
app (step 3), or add that person as a test user.
