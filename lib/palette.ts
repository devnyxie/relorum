// The app's colours: keys into Apple's system palette, mirroring the
// server's palette_colors. The server stores the key, so tags and accounts
// follow light and dark mode instead of carrying one fixed hex value. (The
// CSS tokens are named --tag-* since tags used them first.)
export const PALETTE_COLORS = [
  "blue", "orange", "green", "pink", "purple", "teal", "yellow",
  "indigo", "red", "mint", "cyan", "brown", "gray",
] as const;
export type PaletteColor = (typeof PALETTE_COLORS)[number];

// What an account may take (the server's account_colors): indigo is goals'
// colour and red means negative.
export const ACCOUNT_COLORS = PALETTE_COLORS.filter((c) => c !== "indigo" && c !== "red");

export const paletteVar = (color: PaletteColor) => `var(--tag-${color})`;
