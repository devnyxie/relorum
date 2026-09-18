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
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const RAW_MANIFEST = join(REPO_ROOT, "scripts/thesvg-icons-manifest.json");
const ICONS_DIR = join(REPO_ROOT, "public/icons");
const OUT_DIR = join(REPO_ROOT, "lib/generated");

const CARD_HEX = "1c1c1f"; // app/globals.css --card
const LOW_CONTRAST_THRESHOLD = 3; // WCAG AA minimum for non-text graphical objects

function srgbToLinear(c) {
  c /= 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
function relativeLuminance(hex) {
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}
const CARD_LUMINANCE = relativeLuminance(CARD_HEX);
function contrastRatio(hex) {
  const l = relativeLuminance(hex);
  const [lighter, darker] = l > CARD_LUMINANCE ? [l, CARD_LUMINANCE] : [CARD_LUMINANCE, l];
  return (lighter + 0.05) / (darker + 0.05);
}

const raw = JSON.parse(readFileSync(RAW_MANIFEST, "utf8"));
const brands = raw.filter((i) => i.collection === "brands" || i.collection === "community");

const hints = [];
const catalog = [];
for (const entry of brands) {
  const hasDarkVariant = existsSync(join(ICONS_DIR, entry.slug, "dark.svg"));
  const lowContrast = !hasDarkVariant && contrastRatio(entry.hex) < LOW_CONTRAST_THRESHOLD;
  const key = `brand:${entry.slug}`;

  hints.push({
    key,
    slug: entry.slug,
    title: entry.title,
    hex: `#${entry.hex}`,
    hasDarkVariant,
    lowContrast,
    aliases: entry.aliases ?? [],
  });
  catalog.push({
    key,
    slug: entry.slug,
    title: entry.title,
    hex: `#${entry.hex}`,
    hasDarkVariant,
    lowContrast,
    aliases: entry.aliases ?? [],
    collection: entry.collection,
  });
}

hints.sort((a, b) => a.key.localeCompare(b.key));
catalog.sort((a, b) => a.key.localeCompare(b.key));

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, "icon-render-hints.json"), JSON.stringify(hints));
writeFileSync(join(OUT_DIR, "icon-catalog.json"), JSON.stringify(catalog));

console.log(`Wrote ${hints.length} brand+community entries to lib/generated/icon-render-hints.json and icon-catalog.json`);
console.log(`${hints.filter((h) => h.hasDarkVariant).length} have a real dark variant; ${hints.filter((h) => h.lowContrast).length} need the computed low-contrast chip fallback.`);
