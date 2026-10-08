// Derives the app's brand-icon manifests from the raw thesvg pull (see
// scripts/pull-icons.sh) - two files, two different loading strategies:
//
//   lib/generated/icon-render-hints.json - eager tier, imported directly
//   into lib/icon-map.ts. Small (title/hex/flags only, no `collection`),
//   because ItemIcon renders on every item list row and needs this
//   synchronously - it can't wait on a dynamic import.
//
//   lib/generated/icon-catalog.json - lazy tier, dynamically imported only
//   when IconPickerModal opens. Same entries plus `collection`, used for
//   the picker's browsable/searchable list.
//
// Both are committed to git (small, deterministic from the raw manifest,
// needed for `pnpm build`/`pnpm dev` without ever touching git/bash/
// network) - the opposite tradeoff from public/icons/* and
// scripts/thesvg-icons-manifest.json, which are huge and trivially
// re-fetchable and so stay gitignored.
//
// Usage: node scripts/build-icon-manifest.mjs

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { lightenForCard, needsLightVariant } from "./svg-paint.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const RAW_MANIFEST = join(REPO_ROOT, "scripts/thesvg-icons-manifest.json");
const ICONS_DIR = join(REPO_ROOT, "public/icons");
const OUT_DIR = join(REPO_ROOT, "lib/generated");
const GENERATED_LIGHT = "dark.generated.svg";

const raw = JSON.parse(readFileSync(RAW_MANIFEST, "utf8"));
const brands = raw.filter((i) => i.collection === "brands" || i.collection === "community");

const stats = { native: 0, generated: 0, missing: 0 };

// The file drawn on the dark card: thesvg's own dark variant when it ships
// one, else its default - lightened into a generated file when it would
// vanish against the card.
function cardFile(entry) {
  const fileOf = (variant) => variant && basename(variant);
  const dark = fileOf(entry.variants?.dark);
  if (dark && existsSync(join(ICONS_DIR, entry.slug, dark))) {
    stats.native++;
    return dark;
  }
  const file = fileOf(entry.variants?.default) ?? "default.svg";
  const path = join(ICONS_DIR, entry.slug, file);
  if (!existsSync(path)) {
    stats.missing++;
    return null;
  }
  const svg = readFileSync(path, "utf8");
  if (!needsLightVariant(svg)) return file;
  writeFileSync(join(ICONS_DIR, entry.slug, GENERATED_LIGHT), lightenForCard(svg));
  stats.generated++;
  return GENERATED_LIGHT;
}

const hints = [];
const catalog = [];
for (const entry of brands) {
  const file = cardFile(entry);
  if (!file) continue;
  const hint = {
    key: `brand:${entry.slug}`,
    slug: entry.slug,
    title: entry.title,
    file,
    aliases: entry.aliases ?? [],
  };
  hints.push(hint);
  catalog.push({ ...hint, collection: entry.collection });
}

hints.sort((a, b) => a.key.localeCompare(b.key));
catalog.sort((a, b) => a.key.localeCompare(b.key));

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, "icon-render-hints.json"), JSON.stringify(hints));
writeFileSync(join(OUT_DIR, "icon-catalog.json"), JSON.stringify(catalog));

console.log(`Wrote ${hints.length} brand+community entries to lib/generated/icon-render-hints.json and icon-catalog.json`);
console.log(`${stats.native} use thesvg's dark variant, ${stats.generated} got a generated light variant, ${stats.missing} skipped (file missing).`);
