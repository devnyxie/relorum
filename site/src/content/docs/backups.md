---
title: Backups
description: Back up and restore your Relorum data.
---

Everything Relorum knows, for every account on the instance, is in its
Postgres database: transactions, items, settings and uploaded icons. One
database dump is a complete backup. Keep `.env` and `secrets/` somewhere
safe as well.

## Take a backup

```bash
docker compose exec -T db pg_dump -U relorum -Fc relorum > relorum-$(date +%F).dump
```

Copy the file somewhere that isn't this machine.

## Automatic backups

A daily cron job keeping two weeks of backups:

```bash
# crontab -e
0 4 * * * cd /path/to/relorum && docker compose exec -T db pg_dump -U relorum -Fc relorum > backups/relorum-$(date +\%F).dump && find backups -name '*.dump' -mtime +14 -delete
```

Create the `backups` folder first, and sync it off the machine with your
usual tool.

## Restore

Restoring replaces everything in the database.

```bash
docker compose stop web api
docker compose exec -T db dropdb -U relorum relorum
docker compose exec -T db createdb -U relorum relorum
docker compose exec -T db pg_restore -U relorum -d relorum < relorum-2026-01-31.dump
docker compose up -d
```

## Moving to another machine

Install Relorum on the new machine with the same `.env` and `secrets/`,
start it once, then restore your latest backup there. If the address
changes too, follow [Changing the address](../https/#changing-the-address).
