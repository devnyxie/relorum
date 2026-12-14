---
title: Place data
description: Optional data that helps Relorum recognize shops and restaurants.
---

Relorum names and categorizes payments with a built-in list of merchants.
A payment it doesn't know, like a local café, stays uncategorized. Place
data fills that gap: with it, Relorum looks up the payee's name and city
among the shops, restaurants and services of your country and takes the
category from there.

It's optional, stays on your server, and nothing is looked up online.

## Import a country

```bash
docker compose exec api relorum import-places pl
```

This downloads the country's file (about 55 MB for Poland), loads it in a
few minutes, then re-categorizes the payments of everyone on your instance
who lives in that country. Categories people set by hand stay as they are.
Lookups start on their own; no restart is needed.

Run the same command again to replace a country's data with a newer file.
Settings › Instance › Status shows which countries are loaded.

## Available countries

| Country | Code | Places |
| --- | --- | --- |
| Poland | `pl` | 1.5 million |

Lookups only use the data of each person's own country, so importing
several countries is fine.

## Remove a country

```bash
docker compose exec api relorum remove-places pl
```

Payments keep the categories they already got.

## Add your country

Files are made from Foursquare's open
[FSQ OS Places](https://docs.foursquare.com/data-products/docs/access-fsq-os-places)
dataset. `server/db/fsq_import` in the repository explains how to make one;
open an issue or pull request if you'd like your country added.

Place data © Foursquare, licensed under
[Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0).
