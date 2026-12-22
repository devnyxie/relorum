// Reads and rewrites the colors an SVG actually paints, so the icon build can
// tell when a logo would vanish on the app's dark card and derive a light
// variant for it. Regex-based on purpose: thesvg files are small, flat and
// machine-written, and this only ever touches paint values.

const CARD_HEX = "1c1c1f"; // app/globals.css --card
const MIN_CONTRAST = 3; // WCAG minimum for non-text graphics

const NAMED = {
  black: "000000",
  white: "ffffff",
  red: "ff0000",
  green: "008000",
  blue: "0000ff",
  yellow: "ffff00",
  orange: "ffa500",
  gray: "808080",
  grey: "808080",
  navy: "000080",
  purple: "800080",
  darkblue: "00008b",
  darkgreen: "006400",
  maroon: "800000",
};

const PAINT_ATTR = /\b(fill|stroke|stop-color|flood-color)(\s*=\s*)(["'])(.*?)\3/gi;
const PAINT_STYLE = /\b(fill|stroke|stop-color|flood-color)(\s*:\s*)([^;"'}<]+)/gi;
const ROOT_TAG = /<svg\b[^>]*>/i;

// An <img> has no inherited color, so currentColor and unset fills draw black.
function toRgb(value) {
  const v = value.trim().toLowerCase();
  if (v === "currentcolor") return [0, 0, 0];
  const named = NAMED[v];
  const hex = named ?? (v.startsWith("#") ? v.slice(1) : null);
  if (hex && /^[0-9a-f]+$/.test(hex)) {
    if (hex.length === 3 || hex.length === 4) return [0, 1, 2].map((i) => parseInt(hex[i] + hex[i], 16));
    if (hex.length === 6 || hex.length === 8) return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  }
  const rgb = v.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/);
  if (rgb) return rgb.slice(1, 4).map(Number);
  return null; // none, url(#gradient), inherit, unknown names
}

function luminance([r, g, b]) {
  const lin = (c) => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

const CARD_LUMINANCE = luminance(toRgb(`#${CARD_HEX}`));

function invisibleOnCard(rgb) {
  const l = luminance(rgb);
  const [hi, lo] = l > CARD_LUMINANCE ? [l, CARD_LUMINANCE] : [CARD_LUMINANCE, l];
  return (hi + 0.05) / (lo + 0.05) < MIN_CONTRAST;
}

function rootHasFill(svg) {
  const root = svg.match(ROOT_TAG)?.[0] ?? "";
  return /\bfill\s*=/i.test(root) || /style\s*=\s*["'][^"']*\bfill\s*:/i.test(root);
}

function paints(svg) {
  const found = [];
  for (const m of svg.matchAll(PAINT_ATTR)) found.push(m[4]);
  for (const m of svg.matchAll(PAINT_STYLE)) found.push(m[3]);
  const rgbs = found.map(toRgb).filter(Boolean);
  if (!rootHasFill(svg)) rgbs.push([0, 0, 0]);
  return rgbs;
}

/**
 * True when the logo would vanish on the card: every color it paints is too
 * dark, or it draws in currentColor - thesvg's "foreground" convention, which
 * on this dark app means light even when an accent color sits beside it.
 */
export function needsLightVariant(svg) {
  if (/currentcolor/i.test(svg)) return true;
  const rgbs = paints(svg);
  return rgbs.length > 0 && rgbs.every(invisibleOnCard);
}

/**
 * The logo's main colour as #rrggbb: the colourful paint it uses most, first
 * one on a tie. Null when it only paints black, white or grey.
 */
export function mainColor(svg) {
  const counts = new Map();
  for (const rgb of paints(svg)) {
    if (Math.max(...rgb) - Math.min(...rgb) < 48) continue;
    const hex = `#${rgb.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
    counts.set(hex, (counts.get(hex) ?? 0) + 1);
  }
  let best = null;
  for (const [hex, n] of counts) if (!best || n > counts.get(best)) best = hex;
  return best;
}

/** The same SVG with every too-dark paint (explicit or implicit) turned white. */
export function lightenForCard(svg) {
  const swap = (value) => {
    const rgb = toRgb(value);
    return rgb && invisibleOnCard(rgb) ? "#fff" : value;
  };
  let out = svg
    .replace(PAINT_ATTR, (_, name, eq, q, value) => `${name}${eq}${q}${swap(value)}${q}`)
    .replace(PAINT_STYLE, (_, name, sep, value) => `${name}${sep}${swap(value)}`);
  if (!rootHasFill(out)) out = out.replace(/<svg\b/i, '<svg fill="#fff"');
  return out;
}
