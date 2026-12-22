---
title: HTTPS and remote access
description: Give Relorum an HTTPS address, to connect banks and to use it from your phone.
---

Relorum serves plain HTTP on port 3000. Put HTTPS in front of it before
you connect a bank: banks only send you back to an `https://` address. It's
also what keeps your session safe away from home, and what lets you install
Relorum on your phone.

Pick one of the options below, then set `PUBLIC_URL` in `.env` to the new
address and run `docker compose up -d`.

## Caddy

With a domain pointing at your server, [Caddy](https://caddyserver.com)
gets certificates on its own:

```txt
# Caddyfile
money.example.com {
    reverse_proxy localhost:3000
}
```

## Cloudflare Tunnel

For a domain on Cloudflare, without opening ports. With
[cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/)
running on the same machine, add a rule above the catch-all in its
`config.yml`:

```yaml
ingress:
  - hostname: money.example.com
    service: http://localhost:3000
  - service: http_status:404
```

Then create the DNS record (`cloudflared tunnel route dns <tunnel>
money.example.com`) and restart cloudflared.

## Tailscale

Without a domain, [Tailscale](https://tailscale.com) is one option: it
connects your own devices and gives the machine an HTTPS address only they
can reach. With Tailscale on the machine running Relorum:

```bash
tailscale serve --bg 3000
```

The first time, it asks you to turn on HTTPS certificates for your tailnet.
Relorum is then at `https://<machine>.<tailnet>.ts.net`, from any device
with Tailscale. Connecting a bank through such an address should work, as
only your browser has to reach it, but hasn't been tried yet.

## Other reverse proxies

Nginx, Traefik and others work the same way: forward everything to port
3000, and pass `X-Forwarded-For` so Relorum can tell banks the real client
address on reads you start yourself.

## Keep port 3000 private

Once a proxy or tunnel on the same machine is the way in, set
`PORT=127.0.0.1:3000` in `.env`. Relorum is then reachable only through it.

## Install it on your phone

Open your HTTPS address in your phone's browser and add it to the home
screen (Safari: **Share › Add to Home Screen**; Chrome: **Install app**).
It opens full screen, like your bank's app.

## Changing the address

Everything that sends people back to Relorum knows its address. When it
changes:

1. Set the new `PUBLIC_URL` in `.env` and run `docker compose up -d`.
2. **Enable Banking:** add `PUBLIC_URL` + `/api/bank/callback` to the
   application's allowed redirect URLs.
3. **Google or GitHub sign-in**, if you use them: update the redirect and
   callback URLs, as in [Sign in with Google or GitHub](../sign-in/).

Everyone signs in again once. Bank connections and history stay as they
are.
