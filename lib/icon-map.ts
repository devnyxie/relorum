import iconRenderHints from "./generated/icon-render-hints.json";
import { iconNames as LUCIDE_ICON_NAMES, type IconName } from "lucide-react/dynamic";
import {
  Coffee,
  Droplets,
  SprayCan,
  Wind,
  Sparkles,
  Pill,
  Home,
  Fuel,
  ShieldCheck,
  Dumbbell,
  Lightbulb,
  Battery,
  Shirt,
  Dog,
  Baby,
  Utensils,
  Smartphone,
  Laptop,
  Wrench,
  ShoppingBag,
  CreditCard,
  Package,
  Bell,
  Trash2,
  Sofa,
  Flower2,
  Glasses,
  Stethoscope,
  Sun,
  Brain,
  Cloud,
  KeyRound,
  NotebookPen,
  Music,
  Gamepad2,
  BookOpen,
  AppWindow,
  Refrigerator,
  WashingMachine,
  Tv,
  Printer,
  Router,
  PiggyBank,
  Receipt,
  TrendingUp,
  Wallet,
  Coins,
  Bike,
  Plane,
  ParkingCircle,
  Bus,
  TrainFront,
  Luggage,
  Banknote,
  type LucideIcon,
} from "lucide-react";
import brandCommonWords from "./generated/brand-common-words.json";
import { type Item, type ItemType } from "./domain";
import { createNameMatcher, words, type Strictness } from "./name-match";

/**
 * Brand logos render from real vendored SVG files (public/icons/<slug>/,
 * pulled from thesvg by scripts/pull-icons.sh) as a plain `<img>`, in their
 * true colors. `iconRenderHints` is the generated, committed manifest (see
 * scripts/build-icon-manifest.mjs); its `file` is already the variant to
 * draw on the dark card, including generated light variants of logos that
 * would otherwise vanish there.
 */
interface BrandRenderHint {
  key: string;
  slug: string;
  title: string;
  file: string;
  aliases: string[];
  // The logo's main colour, absent when it's black, white or grey.
  color?: string;
}

const BRAND_HINTS = iconRenderHints as BrandRenderHint[];
const BRAND_HINTS_BY_KEY = new Map<string, BrandRenderHint>(BRAND_HINTS.map((h) => [h.key, h]));

/**
 * One-off, hand-maintained exceptions for a persisted `iconKey` whose slug
 * changed between the old curated 81-brand list and the vendored ~4,935.
 * Checked first in `resolveIconByKey` - without this, an item already
 * saved with the old key would silently fall back to auto-derive instead
 * of resolving (not a crash, but a real regression).
 */
const LEGACY_KEY_ALIASES: Record<string, string> = {
  "brand:protonvpn": "brand:proton-vpn",
};

const EVERYDAY_WORDS = new Set(brandCommonWords.everyday);
const UNCOMMON_WORDS = new Set(brandCommonWords.uncommon);

/**
 * How much of a merchant's name a brand name has to be before we trust it.
 * Several words ("Pizza Hut") or an invented one ("Rossmann") is the brand
 * wherever it appears. An uncommon word ("Discord") or a short code ("DPD")
 * has to open the name. An everyday word has to be the whole name: "Orange
 * Polska S.A." is Orange, but "Kuchnia Marche Express" is not Express - a
 * generic icon beats the wrong logo. A single letter ("C", "X") never is.
 */
function brandStrictness(text: string): Strictness | null {
  const w = words(text);
  if (w.length !== 1) return "anywhere";
  if (w[0].length < 2) return null;
  if (EVERYDAY_WORDS.has(w[0])) return "whole";
  return UNCOMMON_WORDS.has(w[0]) || w[0].length <= 3 ? "leading" : "anywhere";
}

const BRAND_MATCHER = createNameMatcher(
  BRAND_HINTS.flatMap((hint) =>
    [hint.title, ...hint.aliases].flatMap((text) => {
      const strictness = brandStrictness(text);
      return strictness ? [{ text, strictness, value: hint }] : [];
    }),
  ),
);

/**
 * Generic (non-brand) icons. `keywords` is narrow and purpose-specific -
 * the same list `resolveItemIcon` matches against an item's typed name, so
 * it stays tight on purpose (a "Dog house" item shouldn't accidentally
 * resolve to the rent/mortgage icon). `tags` is separate and picker-search
 * only: broader, more literal/visual synonyms for what the icon looks like
 * (e.g. "house" for the rent/mortgage icon) - deliberately excluded from
 * auto-resolve.
 */
interface GenericIconEntry {
  key: string;
  keywords: string[];
  tags?: string[];
  icon: LucideIcon;
}

const GENERIC_ICONS: GenericIconEntry[] = [
  // Household
  { key: "generic:coffee", keywords: ["coffee"], icon: Coffee },
  { key: "generic:water-filter", keywords: ["water filter", "brita"], icon: Droplets, tags: ["water"] },
  { key: "generic:soap", keywords: ["soap", "detergent", "cleaner", "cleaning"], icon: SprayCan },
  { key: "generic:toothpaste", keywords: ["toothpaste", "toothbrush", "floss"], icon: Sparkles, tags: ["hygiene", "dental care"] },
  { key: "generic:kitchen", keywords: ["kitchen", "pan", "cookware"], icon: Utensils },
  { key: "generic:laundry", keywords: ["laundry", "clothing", "clothes"], icon: Shirt },
  { key: "generic:pet", keywords: ["dog", "pet food", "cat litter", "pet"], icon: Dog, tags: ["cat"] },
  { key: "generic:baby", keywords: ["diaper", "baby"], icon: Baby },
  { key: "generic:trash", keywords: ["trash bags", "paper towels", "tissue"], icon: Trash2, tags: ["garbage", "waste"] },
  { key: "generic:furniture", keywords: ["furniture", "sofa", "couch"], icon: Sofa },
  { key: "generic:decor", keywords: ["candle", "plant", "decor"], icon: Flower2, tags: ["home decor", "flowers"] },

  // Health & care
  { key: "generic:vitamin", keywords: ["vitamin", "supplement"], icon: Pill, tags: ["medicine", "prescription"] },
  { key: "generic:contact-lens", keywords: ["contact lens", "lens"], icon: Glasses, tags: ["glasses", "eyewear"] },
  { key: "generic:gym", keywords: ["gym", "fitness", "membership"], icon: Dumbbell, tags: ["workout", "exercise"] },
  { key: "generic:medical", keywords: ["doctor", "medical", "clinic"], icon: Stethoscope, tags: ["checkup", "appointment"] },
  { key: "generic:skincare", keywords: ["sunscreen", "skincare"], icon: Sun, tags: ["spf"] },
  { key: "generic:therapy", keywords: ["therapy", "counseling", "wellness"], icon: Brain, tags: ["mental health"] },

  // Digital
  { key: "generic:software", keywords: ["software", "app subscription"], icon: AppWindow, tags: ["app", "subscription"] },
  { key: "generic:cloud-storage", keywords: ["cloud storage", "backup"], icon: Cloud, tags: ["storage", "backup"] },
  { key: "generic:password-manager", keywords: ["password manager"], icon: KeyRound, tags: ["security", "password"] },
  { key: "generic:notes", keywords: ["notes", "notebook app"], icon: NotebookPen, tags: ["notebook", "writing"] },
  { key: "generic:music", keywords: ["music streaming"], icon: Music, tags: ["music", "audio"] },
  { key: "generic:gaming", keywords: ["gaming subscription"], icon: Gamepad2, tags: ["games", "video games"] },
  { key: "generic:ebook", keywords: ["ebook", "audiobook"], icon: BookOpen, tags: ["reading", "books"] },
  { key: "generic:internet", keywords: ["wifi", "internet", "broadband"], icon: Router, tags: ["router", "isp"] },

  // Home & tech
  { key: "generic:air-filter", keywords: ["air filter", "ac filter", "hvac"], icon: Wind },
  { key: "generic:electric", keywords: ["electric", "electricity", "power", "utility"], icon: Lightbulb, tags: ["electricity", "energy"] },
  { key: "generic:battery", keywords: ["battery", "batteries"], icon: Battery },
  { key: "generic:phone", keywords: ["phone", "mobile"], icon: Smartphone, tags: ["smartphone"] },
  { key: "generic:laptop", keywords: ["laptop", "computer"], icon: Laptop, tags: ["pc", "desktop"] },
  { key: "generic:repair", keywords: ["repair", "maintenance", "tool"], icon: Wrench, tags: ["tools"] },
  { key: "generic:fridge", keywords: ["fridge", "refrigerator"], icon: Refrigerator },
  { key: "generic:washer", keywords: ["washing machine", "dryer"], icon: WashingMachine, tags: ["laundry machine"] },
  { key: "generic:tv", keywords: ["television"], icon: Tv, tags: ["tv"] },
  { key: "generic:printer", keywords: ["printer", "ink"], icon: Printer },

  // Finance
  { key: "generic:bank", keywords: ["bank", "loan", "tax"], icon: Banknote },
  { key: "generic:credit-card", keywords: ["credit card", "debit card"], icon: CreditCard, tags: ["card"] },
  { key: "generic:insurance", keywords: ["insurance"], icon: ShieldCheck, tags: ["coverage"] },
  { key: "generic:savings", keywords: ["savings", "piggy bank"], icon: PiggyBank, tags: ["savings account"] },
  { key: "generic:receipt", keywords: ["invoice", "receipt"], icon: Receipt, tags: ["bill"] },
  { key: "generic:investing", keywords: ["investment", "stocks"], icon: TrendingUp, tags: ["investing", "portfolio"] },
  { key: "generic:wallet", keywords: ["wallet"], icon: Wallet },
  { key: "generic:rent", keywords: ["rent", "mortgage"], icon: Home, tags: ["house", "home", "housing"] },
  { key: "generic:cash", keywords: ["cash", "coins"], icon: Coins, tags: ["money"] },

  // Transport
  { key: "generic:gas", keywords: ["gas", "fuel", "petrol"], icon: Fuel },
  { key: "generic:car-insurance", keywords: ["car insurance", "auto insurance"], icon: ShieldCheck, tags: ["auto insurance"] },
  { key: "generic:parking", keywords: ["parking"], icon: ParkingCircle, tags: ["car park"] },
  { key: "generic:bus", keywords: ["bus", "public transit"], icon: Bus, tags: ["transit"] },
  { key: "generic:train", keywords: ["train"], icon: TrainFront, tags: ["railway", "commute"] },
  { key: "generic:bike", keywords: ["bike", "bicycle", "scooter"], icon: Bike },
  { key: "generic:flight", keywords: ["flight", "airline"], icon: Plane, tags: ["travel"] },
  { key: "generic:luggage", keywords: ["luggage", "suitcase"], icon: Luggage, tags: ["travel"] },
];

// Curated by hand, so a keyword counts wherever it appears in the name.
const GENERIC_MATCHER = createNameMatcher(
  GENERIC_ICONS.flatMap((entry) => entry.keywords.map((text) => ({ text, strictness: "anywhere" as const, value: entry }))),
);
const GENERIC_SUGGESTER = createNameMatcher(
  GENERIC_ICONS.flatMap((entry) =>
    [...entry.keywords, ...(entry.tags ?? [])].map((text) => ({ text, strictness: "anywhere" as const, value: entry })),
  ),
);

export const TYPE_ICON_FALLBACK: Record<ItemType, LucideIcon> = {
  consumable: ShoppingBag,
  subscription: CreditCard,
  durable: Package,
  obligation: Bell,
};

/** Stable catalog keys for TYPE_ICON_FALLBACK - same rationale as CATEGORY_KEYS. */
const TYPE_KEYS: Record<ItemType, string> = {
  consumable: "type:consumable",
  subscription: "type:subscription",
  durable: "type:durable",
  obligation: "type:obligation",
};

export type ResolvedIcon =
  | { kind: "brand-svg"; src: string; color?: string }
  | { kind: "generic"; Icon: LucideIcon }
  | { kind: "lucide-dynamic"; name: IconName }
  | { kind: "emoji"; emoji: string };

// An emoji selection round-trips through the same "namespace:key" iconKey
// shape every other catalog choice uses (see server/items/icon.go's
// iconKeyPattern) - the codepoint, hex-encoded, is the key. codePointAt(0)
// only covers a single Unicode codepoint, so a multi-codepoint sequence
// (a ZWJ family emoji, a flag) won't round-trip exactly - an accepted
// limitation for the curated single-codepoint set EMOJI_CATALOG offers.
export function emojiIconKey(emoji: string): string {
  return `emoji:${emoji.codePointAt(0)!.toString(16)}`;
}

function decodeEmojiIconKey(key: string): string | undefined {
  const hex = key.slice("emoji:".length);
  const codePoint = parseInt(hex, 16);
  return Number.isNaN(codePoint) ? undefined : String.fromCodePoint(codePoint);
}

/** Every lucide icon name (~1,994), for the picker's "Basic icons" tab -
 * loaded via lucide-react's own dynamic-import mechanism (DynamicIcon,
 * see components/app/item-icon.tsx and icon-picker-grid.tsx), not
 * statically imported, so browsing/picking from the full library doesn't
 * bundle all of it. Small (just names, ~30KB) so this list itself is
 * still fine to keep eagerly loaded, unlike the much heavier brand
 * catalog. Separate from GENERIC_ICONS below, which stays hand-curated
 * and purpose-tuned for auto-resolving an icon from an item's typed name
 * - that's a different, narrower job than "browse everything." */
const LUCIDE_NAME_SET = new Set(LUCIDE_ICON_NAMES);

function toBrandSvg(hint: BrandRenderHint): ResolvedIcon {
  return { kind: "brand-svg", src: `/icons/${hint.slug}/${hint.file}`, color: hint.color };
}

/**
 * Resolves the best icon for an item: brand logo → keyword-matched product
 * icon → generic type icon. Always returns something —
 * never a blank/broken icon.
 */
// A brand logo for a name, when the name is a known brand.
export function resolveBrandIcon(name: string): ResolvedIcon | null {
  const brand = BRAND_MATCHER.best(name);
  return brand ? toBrandSvg(brand) : null;
}

export function resolveItemIcon(
  item: Pick<Item, "name" | "type">,
): ResolvedIcon {
  const brand = BRAND_MATCHER.best(item.name);
  if (brand) return toBrandSvg(brand);

  const generic = GENERIC_MATCHER.best(item.name);
  if (generic) return { kind: "generic", Icon: generic.icon };

  return { kind: "generic", Icon: TYPE_ICON_FALLBACK[item.type] };
}

/**
 * What the icon picker suggests for a name: every brand and generic icon
 * its words point to, using the same matching as resolveItemIcon, so the
 * automatic icon always comes first.
 */
export function suggestedIconsFor(name: string): IconCatalogItem[] {
  const brands = BRAND_MATCHER.all(name);
  const generics = GENERIC_SUGGESTER.all(name);
  return [
    ...brands.map((hint) => ({ key: hint.key, label: hint.title, resolved: toBrandSvg(hint), keywords: hint.aliases })),
    ...generics.map((g) => ({ key: g.key, label: lucideLabel(g.keywords[0].replace(/ /g, "-")), resolved: { kind: "generic", Icon: g.icon } as ResolvedIcon, keywords: g.keywords })),
  ];
}

/** key -> ResolvedIcon for generic/type only - brand lookups go
 * through BRAND_HINTS_BY_KEY instead (see resolveIconByKey), since that
 * pool is generated separately and far larger. */
const ICON_BY_KEY = new Map<string, ResolvedIcon>();
for (const g of GENERIC_ICONS) {
  ICON_BY_KEY.set(g.key, { kind: "generic", Icon: g.icon });
}
for (const [type, Icon] of Object.entries(TYPE_ICON_FALLBACK) as [ItemType, LucideIcon][]) {
  ICON_BY_KEY.set(TYPE_KEYS[type], { kind: "generic", Icon });
}

/**
 * Renders a persisted `Item.iconKey` back to a `ResolvedIcon` - the
 * inverse of every catalog lookup above, used once a user has explicitly
 * overridden an item's icon via IconPickerModal. Returns `undefined` for
 * an unknown/stale key (e.g. a future catalog edit that drops an entry) -
 * callers should fall back to `resolveItemIcon(item)` in that case, never
 * render nothing.
 */
export function resolveIconByKey(key: string): ResolvedIcon | undefined {
  if (key.startsWith("lucide:")) {
    const name = key.slice("lucide:".length) as IconName;
    return LUCIDE_NAME_SET.has(name) ? { kind: "lucide-dynamic", name } : undefined;
  }
  if (key.startsWith("emoji:")) {
    const emoji = decodeEmojiIconKey(key);
    return emoji ? { kind: "emoji", emoji } : undefined;
  }
  const resolvedKey = LEGACY_KEY_ALIASES[key] ?? key;
  const brandHint = BRAND_HINTS_BY_KEY.get(resolvedKey);
  if (brandHint) return toBrandSvg(brandHint);
  return ICON_BY_KEY.get(resolvedKey);
}

export interface IconCatalogItem {
  key: string;
  label: string;
  resolved: ResolvedIcon;
  keywords: string[];
}

function lucideLabel(name: string): string {
  return name.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}

/**
 * The picker's "Basic icons" tab: the full lucide-react library
 * (~1,994 icons, rendered via DynamicIcon - see components/app/item-icon.tsx),
 * not the small hand-curated GENERIC_ICONS set above. GENERIC_ICONS still
 * exists and is unchanged - it's a different, narrower job (mapping an
 * item's typed name to a sensible icon automatically), not a browsing
 * catalog. One flat searchable list, same shape as the brand tab, rather
 * than trying to sort ~1,994 icons into hand-made groups
 * (there's no data source for that mapping, and forcing one would just
 * reintroduce the "small curated set" problem this replaces). `iconNames`
 * is tiny (just strings), so unlike the brand catalog this is fine to
 * keep eager/sync - no lazy-loading needed for the list itself, only for
 * each icon's own code when it's actually rendered.
 */
export function getGenericIconCatalog(): { section: string; items: IconCatalogItem[] }[] {
  return [
    {
      section: "Icons",
      items: LUCIDE_ICON_NAMES.map((name) => ({
        key: `lucide:${name}`,
        label: lucideLabel(name),
        resolved: { kind: "lucide-dynamic", name },
        keywords: [name.replace(/-/g, " ")],
      })),
    },
  ];
}

/**
 * The brand half of the picker's catalog - ~4,935 entries, dynamically
 * imported only when IconPickerModal actually opens (module-cached after
 * the first open, so repeat opens are free) rather than bundled eagerly
 * like the generic catalog above. See lib/generated/icon-catalog.json
 * (scripts/build-icon-manifest.mjs) for how this data is produced.
 */
export async function loadBrandCatalogSection(): Promise<{ section: string; items: IconCatalogItem[] }> {
  const { default: entries } = await import("./generated/icon-catalog.json");
  return {
    section: "Brands",
    items: (entries as (BrandRenderHint & { collection: string })[]).map((e) => ({
      key: e.key,
      label: e.title,
      resolved: toBrandSvg(e),
      keywords: [e.title, ...e.aliases],
    })),
  };
}
