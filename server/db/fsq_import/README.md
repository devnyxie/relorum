# Making the place data files

Self-hosters load place data with `relorum import-places <country>`, which
downloads `places-<cc>.parquet` from the
[`places` release](https://github.com/devnyxie/relorum/releases/tag/places).
This directory makes those files from Foursquare's open
[FSQ OS Places](https://docs.foursquare.com/data-products/docs/access-fsq-os-places)
dataset (Apache 2.0), through its official
[Hugging Face mirror](https://huggingface.co/datasets/foursquare/fsq-os-places).

## Make them

You need DuckDB, curl and a Hugging Face read token:

1. Accept the dataset's terms on its Hugging Face page (approved at once).
2. Create a token of type Read under Settings › Access Tokens.

```bash
cd server/db/fsq_import
HF_TOKEN=hf_... ./build.sh            # latest release
HF_TOKEN=hf_... ./build.sh 2026-12-17 # a given one
```

It downloads the release's places (about 11 GB, cached in
`~/.cache/fsq-os-places`, or `$FSQ_CACHE`), writes a file per country of
`countries.csv` to `out/` and prints their counts. About two minutes after
the download.

A country is added with a row in `countries.csv`: its code, name, and the
ways its own name trails a city in the data ("Wrocław Polska").

## Publish them

```bash
gh release upload places out/places-*.parquet --clobber --repo devnyxie/relorum
```

Then update the counts in the release notes and on the docs' Place data
page, and try one with `relorum import-places <cc>` on a local install.

## Cleaning

Lookups match `locality` exactly after folding, so `extract.sql` cleans it:
it drops leading postal codes, anything after a comma, Italian province
codes and trailing country names, and folds numbered districts ("Praha 2",
"Paris 12eme Arrondissement") into their city. Places Foursquare marks
closed, duplicate or otherwise unresolved are left out.
