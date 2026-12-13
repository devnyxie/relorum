---
title: HTTPS and remote access
description: Reach Relorum securely from your phone, outside your home network.
---

Relorum serves plain HTTP on port 3000. That's fine on your own machine,
but anywhere else, put HTTPS in front of it: sessions travel in cookies,
and banks redirect back to your instance.

Whichever option you choose, set `PUBLIC_URL` to the resulting `https://`
address and update the redirect URL in Enable Banking to match.

## Caddy

[Caddy](https://caddyserver.com) obtains certificates on its own. With a
domain pointing at your server:

```txt
# Caddyfile
money.example.com {
    reverse_proxy localhost:3000
}
```

## Cloudflare Tunnel

No open ports and no static IP needed, for a domain on Cloudflare. With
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
money.example.com`, or a proxied CNAME to `<tunnel-id>.cfargotunnel.com`)
and restart cloudflared. Set `PORT=127.0.0.1:3000` in `.env` so the app is
reachable only through the tunnel.

## Tailscale

[Tailscale](https://tailscale.com) keeps Relorum private to your own
devices: `tailscale serve --bg 3000` gives it an HTTPS address on your
tailnet.

## Other reverse proxies

Nginx, Traefik and others work the same way: forward everything to port
3000, and pass `X-Forwarded-For` so Relorum can tell banks the real client
address on reads you start yourself.

## Install it on your phone

Once Relorum is on HTTPS, open it in your phone's browser and add it to the
home screen (Safari: **Share › Add to Home Screen**; Chrome: **Install
app**). It opens full screen, like your bank's app.
