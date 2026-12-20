#!/usr/bin/env bash
# Makes out/places-<cc>.parquet for every country in countries.csv from one
# FSQ OS Places release. See README.md.
#   HF_TOKEN=hf_... ./build.sh [release date, e.g. 2026-12-17; default latest]
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
repo=foursquare/fsq-os-places
api=https://huggingface.co/api/datasets/$repo
: "${HF_TOKEN:?set HF_TOKEN to a Hugging Face read token (see README.md)}"
export HF_TOKEN
auth=(-H "Authorization: Bearer $HF_TOKEN")

release=${1:-$(curl -sf "${auth[@]}" "$api/tree/main/release" |
  grep -o '"path":"release/dt=[0-9-]*"' | grep -o '[0-9-]\{10\}' | sort | tail -1)}
[ -n "$release" ] || { echo "couldn't find a release (is the token valid and are the terms accepted?)" >&2; exit 1; }

cache=${FSQ_CACHE:-${XDG_CACHE_HOME:-$HOME/.cache}/fsq-os-places}/dt=$release
mkdir -p "$cache"
echo "release $release -> $cache"

curl -sf "${auth[@]}" "$api/tree/main/release/dt=$release/places/parquet" |
  grep -o '"path":"[^"]*\.parquet"' | cut -d'"' -f4 |
  xargs -P 6 -I{} sh -c '
    f="$1/$(basename "$2")"
    [ -s "$f" ] && exit 0
    curl -sfL -H "Authorization: Bearer $HF_TOKEN" -o "$f.part" "https://huggingface.co/datasets/'"$repo"'/resolve/main/$2" && mv "$f.part" "$f"
  ' _ "$cache" {}

out=$here/out
rm -rf "$out"
mkdir -p "$out"
FSQ_RELEASE_DIR=$cache FSQ_COUNTRIES=$here/countries.csv FSQ_OUT=$out/partitions \
  duckdb < "$here/extract.sql"

for dir in "$out"/partitions/country=*; do
  cc=${dir##*=}
  mv "$dir"/*.parquet "$out/places-${cc,,}.parquet"
done
rm -rf "$out/partitions"

duckdb -c "SELECT country, count(*) AS places, count(DISTINCT locality) AS localities
           FROM '$out/places-*.parquet' GROUP BY 1 ORDER BY 1"
ls -lh "$out"
