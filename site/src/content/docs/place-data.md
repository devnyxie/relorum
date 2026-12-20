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

This downloads the country's file (sizes below), loads it in a few
minutes, up to about ten for the largest countries, then re-categorizes the
payments of everyone on your instance who lives in that country. Categories people set by hand stay as they are.
Lookups start on their own; no restart is needed.

Run the same command again to replace a country's data with a newer file.
Settings › Instance › Status shows which countries are loaded.

## Available countries

| Country | Code | Places | Download |
| --- | --- | --- | --- |
| Austria | `at` | 670 thousand | 17 MB |
| Belgium | `be` | 1.0 million | 24 MB |
| Bulgaria | `bg` | 156 thousand | 4 MB |
| Croatia | `hr` | 289 thousand | 7 MB |
| Cyprus | `cy` | 92 thousand | 2 MB |
| Czechia | `cz` | 465 thousand | 11 MB |
| Denmark | `dk` | 367 thousand | 9 MB |
| Estonia | `ee` | 72 thousand | 2 MB |
| Finland | `fi` | 538 thousand | 12 MB |
| France | `fr` | 3.2 million | 75 MB |
| Germany | `de` | 4.8 million | 126 MB |
| Greece | `gr` | 462 thousand | 12 MB |
| Hungary | `hu` | 394 thousand | 9 MB |
| Iceland | `is` | 24 thousand | under 1 MB |
| Ireland | `ie` | 128 thousand | 3 MB |
| Italy | `it` | 2.7 million | 67 MB |
| Latvia | `lv` | 319 thousand | 7 MB |
| Liechtenstein | `li` | 1,262 | under 1 MB |
| Lithuania | `lt` | 53 thousand | 1 MB |
| Luxembourg | `lu` | 37 thousand | under 1 MB |
| Malta | `mt` | 15 thousand | under 1 MB |
| Netherlands | `nl` | 1.1 million | 25 MB |
| Norway | `no` | 295 thousand | 7 MB |
| Poland | `pl` | 1.5 million | 42 MB |
| Portugal | `pt` | 393 thousand | 10 MB |
| Romania | `ro` | 270 thousand | 6 MB |
| Slovakia | `sk` | 99 thousand | 2 MB |
| Slovenia | `si` | 47 thousand | 1 MB |
| Spain | `es` | 1.8 million | 42 MB |
| Sweden | `se` | 905 thousand | 22 MB |
| United Kingdom | `gb` | 3.9 million | 91 MB |

Every country in the European Economic Area and the United Kingdom has a
file, the same countries Relorum connects banks in. Lookups only use the
data of each person's own country, so importing several countries is fine.

Recognizing a payee also depends on reading the bank's payment
descriptions. Polish banks' formats (card payments, BLIK, refunds) are
tested on real statements. Other countries' are read from the shapes
banks commonly use, like "COMPRA CON TARJETA MERCADONA VALENCIA" or
"CARREFOUR ST GIL BE1060 BRUXELLES", and haven't met a real account yet.
A payment matches a shop in the town it names, or else only a chain,
which keeps transfers to people from passing for shops. Sharing an
anonymized example of your bank's descriptions in an issue helps.

## Remove a country

```bash
docker compose exec api relorum remove-places pl
```

Payments keep the categories they already got.

## Where the data comes from

Files are made from Foursquare's open
[FSQ OS Places](https://docs.foursquare.com/data-products/docs/access-fsq-os-places)
dataset's December 2026 release, without closed or duplicate places.
`server/db/fsq_import` in the repository explains how to make them.

Place data © Foursquare, licensed under
[Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0).
