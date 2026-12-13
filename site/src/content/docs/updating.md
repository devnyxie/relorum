---
title: Updating
description: Move to a new version of Relorum.
---

New versions are published as Docker images. Updating takes a minute:

```bash
cd relorum
docker compose pull
docker compose up -d
```

The API applies any database changes when it starts, so there's no separate
migration step. Your data is kept: it lives in the `db` volume, not in the
containers.

Before a big update, [take a backup](../backups/). It's quick, and it's the
only way back if something goes wrong.

## Knowing when there's an update

Releases are listed on
[GitHub](https://github.com/devnyxie/relorum/releases). To be notified,
use **Watch › Custom › Releases** on the repository. The version you run is
under **Settings › About**.

## Updating on your own schedule

By default `docker compose pull` takes the latest release. To choose when
you move, pin a version in `.env`:

```bash
RELORUM_VERSION=1.2.0
```

and change it when you're ready.

## Updating automatically

A tool like [Watchtower](https://containrrr.dev/watchtower/) can pull and
restart the containers for you. If you do that, schedule
[automatic backups](../backups/#automatic-backups) too.

## Going back

Relorum's database changes can't always be undone by an older version. To
return to an earlier version, restore the backup you took before updating,
then set `RELORUM_VERSION` to that version.
