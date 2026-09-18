#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="$REPO_ROOT/public/icons"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "Cloning thesvg (sparse, icons only)..."
git clone --quiet --depth 1 --filter=blob:none --sparse \
  https://github.com/glincker/thesvg.git "$TMP/thesvg"
git -C "$TMP/thesvg" sparse-checkout set --no-cone '/public/icons' '/src/data/icons.json' >/dev/null

mkdir -p "$DEST"

echo "Copying new icon folders (existing ones are left untouched)..."
added=0
for src_dir in "$TMP/thesvg/public/icons"/*/; do
  slug="$(basename "$src_dir")"
  if [ -d "$DEST/$slug" ]; then
    continue
  fi
  cp -r "$src_dir" "$DEST/$slug"
  added=$((added + 1))
done

cp "$TMP/thesvg/src/data/icons.json" "$REPO_ROOT/scripts/thesvg-icons-manifest.json"

echo "Added $added new icon folders. Manifest saved to scripts/thesvg-icons-manifest.json."
echo "Run scripts/build-icon-manifest.mjs to regenerate the app's searchable catalog from it."
