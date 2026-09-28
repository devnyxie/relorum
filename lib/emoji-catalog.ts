/**
 * SUGGESTED_EMOJI is a small "Frequently used" shortcut row, pinned first
 * in the picker - the full set below it comes from `unicode-emoji-json`
 * (~1,914 entries with name/group), loaded lazily via loadFullEmojiCatalog,
 * the exact same dynamic-import convention lib/icon-map.ts's
 * loadBrandCatalogSection uses for the (much larger) brand catalog. Hand-
 * curating the *entire* emoji set the way GENERIC_ICONS curates icons
 * would just be redoing Unicode's own work worse.
 */
export interface EmojiCatalogItem {
  emoji: string;
  label: string;
  keywords: string[];
}

export const SUGGESTED_EMOJI: EmojiCatalogItem[] = [
  { emoji: "🎯", label: "Target", keywords: ["goal", "target", "aim"] },
  { emoji: "💰", label: "Money bag", keywords: ["money", "savings", "cash"] },
  { emoji: "🏠", label: "House", keywords: ["home", "house", "apartment"] },
  { emoji: "🚗", label: "Car", keywords: ["car", "vehicle"] },
  { emoji: "✈️", label: "Airplane", keywords: ["travel", "flight", "trip", "vacation"] },
  { emoji: "📱", label: "Phone", keywords: ["phone", "iphone", "mobile"] },
  { emoji: "🎓", label: "Graduation cap", keywords: ["education", "graduation", "school"] },
  { emoji: "💍", label: "Ring", keywords: ["wedding", "ring", "engagement"] },
  { emoji: "👶", label: "Baby", keywords: ["baby", "family"] },
  { emoji: "🐶", label: "Dog", keywords: ["dog", "pet"] },
  { emoji: "🎁", label: "Gift", keywords: ["gift", "present"] },
  { emoji: "⭐", label: "Star", keywords: ["star", "favorite"] },
];

// Raw shape of node_modules/unicode-emoji-json/data-by-group.json - keyed
// by a numeric group index (already in a sensible display order), not by
// group name.
interface RawEmojiEntry {
  emoji: string;
  name: string;
  slug: string;
}
interface RawEmojiGroup {
  name: string;
  emojis: RawEmojiEntry[];
}

let cached: { section: string; items: EmojiCatalogItem[] }[] | null = null;

export async function loadFullEmojiCatalog(): Promise<
  { section: string; items: EmojiCatalogItem[] }[]
> {
  if (cached) return cached;
  const mod = await import("unicode-emoji-json/data-by-group.json");
  const groups: Record<string, RawEmojiGroup> = (mod.default ?? mod) as unknown as Record<
    string,
    RawEmojiGroup
  >;
  cached = Object.keys(groups)
    .sort((a, b) => Number(a) - Number(b))
    .map((key) => {
      const group = groups[key];
      return {
        section: group.name,
        items: group.emojis.map((e) => ({
          emoji: e.emoji,
          label: e.name,
          keywords: [e.name, e.slug.replace(/_/g, " ")],
        })),
      };
    });
  return cached;
}
