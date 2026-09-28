import iconRenderHints from "./generated/icon-render-hints.json";
import { iconNames as LUCIDE_ICON_NAMES, type IconName } from "lucide-react/dynamic";
import {
  Coffee,
  Droplets,
  SprayCan,
  Wind,
  Sparkles,
  HeartPulse,
  Pill,
  Home,
  Car,
  Fuel,
  ShieldCheck,
  Landmark,
  Dumbbell,
  Wifi,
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
import { type Item, type ItemType } from "./domain";

/**
 * Brand logos render from real vendored SVG files (public/icons/<slug>/,
 * pulled from thesvg's source repo by scripts/pull-icons.sh), not React
 * icon components - they need their true fixed color, never dynamically
 * tinted the way GENERIC_ICONS below are, so a plain `<img>` (see
 * components/app/brand-icon.tsx) is simpler and sufficient. This file's
 * `iconRenderHints` import is the generated, committed manifest (see
 * scripts/build-icon-manifest.mjs) - {key, slug, title, hex,
 * hasDarkVariant, lowContrast, aliases} for every brand/community icon
 * (~4,935). `lowContrast` is computed there from the real hex via WCAG
 * contrast against `--card`, not guessed - it only matters when
 * `hasDarkVariant` is false (a real dark-background variant is already
 * correct, no chip-swap fallback needed).
 */
interface BrandRenderHint {
  key: string;
  slug: string;
  title: string;
  hex: string;
  hasDarkVariant: boolean;
  lowContrast: boolean;
  aliases: string[];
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

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Word-boundary regex per keyword, not substring `includes()` - the old
 * 81-entry BRAND_ICONS list was hand-curated specifically to avoid false
 * positives (deliberately narrow keywords); this pool is 4,935 uncurated
 * titles/aliases, many short/generic, so a plain substring match would
 * make lots of ordinary item names accidentally resolve to some unrelated
 * brand. Keywords under 3 characters are dropped entirely for the same
 * reason (single/double-letter aliases are pure noise for this purpose).
 */
const BRAND_KEYWORD_INDEX: { re: RegExp; hint: BrandRenderHint }[] = BRAND_HINTS.flatMap((hint) => {
  const keywords = [hint.title, ...hint.aliases].map((k) => k.toLowerCase()).filter((k) => k.length >= 3);
  return keywords.map((k) => ({ re: new RegExp(`\\b${escapeRegExp(k)}\\b`, "i"), hint }));
});

/**
 * Generic (non-brand) icons. `keywords` is narrow and purpose-specific -
 * the same list `resolveItemIcon` matches against an item's typed name, so
 * it stays tight on purpose (a "Dog house" item shouldn't accidentally
 * resolve to the rent/mortgage icon). `tags` is separate and picker-search
 * only: broader, more literal/visual synonyms for what the icon looks like
 * (e.g. "house" for the rent/mortgage icon) - deliberately excluded from
 * auto-resolve. `category` is one of `CATEGORIES`' names (lib/domain.ts) -
 * it's what groups these into IconPickerModal's sections, reusing the
 * same taxonomy already shown elsewhere in the app rather than inventing
 * a second one.
 */
interface GenericIconEntry {
  key: string;
  category: string;
  keywords: string[];
  tags?: string[];
  icon: LucideIcon;
}

const GENERIC_ICONS: GenericIconEntry[] = [
  // Household
  { key: "generic:coffee", category: "Household", keywords: ["coffee"], icon: Coffee },
  { key: "generic:water-filter", category: "Household", keywords: ["water filter", "brita"], icon: Droplets, tags: ["water"] },
  { key: "generic:soap", category: "Household", keywords: ["soap", "detergent", "cleaner", "cleaning"], icon: SprayCan },
  { key: "generic:toothpaste", category: "Household", keywords: ["toothpaste", "toothbrush", "floss"], icon: Sparkles, tags: ["hygiene", "dental care"] },
  { key: "generic:kitchen", category: "Household", keywords: ["kitchen", "pan", "cookware"], icon: Utensils },
  { key: "generic:laundry", category: "Household", keywords: ["laundry", "clothing", "clothes"], icon: Shirt },
  { key: "generic:pet", category: "Household", keywords: ["dog", "pet food", "cat litter", "pet"], icon: Dog, tags: ["cat"] },
  { key: "generic:baby", category: "Household", keywords: ["diaper", "baby"], icon: Baby },
  { key: "generic:trash", category: "Household", keywords: ["trash bags", "paper towels", "tissue"], icon: Trash2, tags: ["garbage", "waste"] },
  { key: "generic:furniture", category: "Household", keywords: ["furniture", "sofa", "couch"], icon: Sofa },
  { key: "generic:decor", category: "Household", keywords: ["candle", "plant", "decor"], icon: Flower2, tags: ["home decor", "flowers"] },

  // Health & care
  { key: "generic:vitamin", category: "Health & care", keywords: ["vitamin", "supplement"], icon: Pill, tags: ["medicine", "prescription"] },
  { key: "generic:contact-lens", category: "Health & care", keywords: ["contact lens", "lens"], icon: Glasses, tags: ["glasses", "eyewear"] },
  { key: "generic:gym", category: "Health & care", keywords: ["gym", "fitness", "membership"], icon: Dumbbell, tags: ["workout", "exercise"] },
  { key: "generic:medical", category: "Health & care", keywords: ["doctor", "medical", "clinic"], icon: Stethoscope, tags: ["checkup", "appointment"] },
  { key: "generic:skincare", category: "Health & care", keywords: ["sunscreen", "skincare"], icon: Sun, tags: ["spf"] },
  { key: "generic:therapy", category: "Health & care", keywords: ["therapy", "counseling", "wellness"], icon: Brain, tags: ["mental health"] },

  // Digital
  { key: "generic:software", category: "Digital", keywords: ["software", "app subscription"], icon: AppWindow, tags: ["app", "subscription"] },
  { key: "generic:cloud-storage", category: "Digital", keywords: ["cloud storage", "backup"], icon: Cloud, tags: ["storage", "backup"] },
  { key: "generic:password-manager", category: "Digital", keywords: ["password manager"], icon: KeyRound, tags: ["security", "password"] },
  { key: "generic:notes", category: "Digital", keywords: ["notes", "notebook app"], icon: NotebookPen, tags: ["notebook", "writing"] },
  { key: "generic:music", category: "Digital", keywords: ["music streaming"], icon: Music, tags: ["music", "audio"] },
  { key: "generic:gaming", category: "Digital", keywords: ["gaming subscription"], icon: Gamepad2, tags: ["games", "video games"] },
  { key: "generic:ebook", category: "Digital", keywords: ["ebook", "audiobook"], icon: BookOpen, tags: ["reading", "books"] },
  { key: "generic:internet", category: "Digital", keywords: ["wifi", "internet", "broadband"], icon: Router, tags: ["router", "isp"] },

  // Home & tech
  { key: "generic:air-filter", category: "Home & tech", keywords: ["air filter", "ac filter", "hvac"], icon: Wind },
  { key: "generic:electric", category: "Home & tech", keywords: ["electric", "power", "utility"], icon: Lightbulb, tags: ["electricity", "energy"] },
  { key: "generic:battery", category: "Home & tech", keywords: ["battery", "batteries"], icon: Battery },
  { key: "generic:phone", category: "Home & tech", keywords: ["phone", "mobile"], icon: Smartphone, tags: ["smartphone"] },
  { key: "generic:laptop", category: "Home & tech", keywords: ["laptop", "computer"], icon: Laptop, tags: ["pc", "desktop"] },
  { key: "generic:repair", category: "Home & tech", keywords: ["repair", "maintenance", "tool"], icon: Wrench, tags: ["tools"] },
  { key: "generic:fridge", category: "Home & tech", keywords: ["fridge", "refrigerator"], icon: Refrigerator },
  { key: "generic:washer", category: "Home & tech", keywords: ["washing machine", "dryer"], icon: WashingMachine, tags: ["laundry machine"] },
  { key: "generic:tv", category: "Home & tech", keywords: ["television"], icon: Tv, tags: ["tv"] },
  { key: "generic:printer", category: "Home & tech", keywords: ["printer", "ink"], icon: Printer },

  // Finance
  { key: "generic:bank", category: "Finance", keywords: ["bank", "loan", "tax"], icon: Banknote },
  { key: "generic:credit-card", category: "Finance", keywords: ["credit card", "debit card"], icon: CreditCard, tags: ["card"] },
  { key: "generic:insurance", category: "Finance", keywords: ["insurance"], icon: ShieldCheck, tags: ["coverage"] },
  { key: "generic:savings", category: "Finance", keywords: ["savings", "piggy bank"], icon: PiggyBank, tags: ["savings account"] },
  { key: "generic:receipt", category: "Finance", keywords: ["invoice", "receipt"], icon: Receipt, tags: ["bill"] },
  { key: "generic:investing", category: "Finance", keywords: ["investment", "stocks"], icon: TrendingUp, tags: ["investing", "portfolio"] },
  { key: "generic:wallet", category: "Finance", keywords: ["wallet"], icon: Wallet },
  { key: "generic:rent", category: "Finance", keywords: ["rent", "mortgage"], icon: Home, tags: ["house", "home", "housing"] },
  { key: "generic:cash", category: "Finance", keywords: ["cash", "coins"], icon: Coins, tags: ["money"] },

  // Transport
  { key: "generic:gas", category: "Transport", keywords: ["gas", "fuel", "petrol"], icon: Fuel },
  { key: "generic:car-insurance", category: "Transport", keywords: ["car insurance", "auto insurance"], icon: ShieldCheck, tags: ["auto insurance"] },
  { key: "generic:parking", category: "Transport", keywords: ["parking"], icon: ParkingCircle, tags: ["car park"] },
  { key: "generic:bus", category: "Transport", keywords: ["bus", "public transit"], icon: Bus, tags: ["transit"] },
  { key: "generic:train", category: "Transport", keywords: ["train"], icon: TrainFront, tags: ["railway", "commute"] },
  { key: "generic:bike", category: "Transport", keywords: ["bike", "bicycle", "scooter"], icon: Bike },
  { key: "generic:flight", category: "Transport", keywords: ["flight", "airline"], icon: Plane, tags: ["travel"] },
  { key: "generic:luggage", category: "Transport", keywords: ["luggage", "suitcase"], icon: Luggage, tags: ["travel"] },
];

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  Household: ShoppingBag,
  "Health & care": HeartPulse,
  Digital: Wifi,
  "Home & tech": Package,
  Finance: Landmark,
  Transport: Car,
};

/** Stable catalog keys for CATEGORY_ICONS, parallel map since the Record
 * above is read directly by add-item-modal.tsx's Type/Category pills and
 * shouldn't change shape. */
const CATEGORY_KEYS: Record<string, string> = {
  Household: "category:household",
  "Health & care": "category:health-care",
  Digital: "category:digital",
  "Home & tech": "category:home-tech",
  Finance: "category:finance",
  Transport: "category:transport",
};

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
  | { kind: "brand-svg"; slug: string; hasDarkVariant: boolean; lowContrast: boolean }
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

function findEntryByKeyword<T extends { keywords: string[] }>(
  name: string,
  entries: T[],
): T | null {
  const lower = name.toLowerCase();
  for (const entry of entries) {
    if (entry.keywords.some((k) => lower.includes(k))) return entry;
  }
  return null;
}

function toBrandSvg(hint: BrandRenderHint): ResolvedIcon {
  return { kind: "brand-svg", slug: hint.slug, hasDarkVariant: hint.hasDarkVariant, lowContrast: hint.lowContrast };
}

/**
 * Resolves the best icon for an item: brand logo → keyword-matched product
 * icon → category icon → generic type icon. Always returns something —
 * never a blank/broken icon.
 */
export function resolveItemIcon(
  item: Pick<Item, "name" | "category" | "type">,
): ResolvedIcon {
  const match = BRAND_KEYWORD_INDEX.find(({ re }) => re.test(item.name));
  if (match) return toBrandSvg(match.hint);

  const generic = findEntryByKeyword(item.name, GENERIC_ICONS);
  if (generic) return { kind: "generic", Icon: generic.icon };

  const category = CATEGORY_ICONS[item.category];
  if (category) return { kind: "generic", Icon: category };

  return { kind: "generic", Icon: TYPE_ICON_FALLBACK[item.type] };
}

/** key -> ResolvedIcon for generic/category/type only - brand lookups go
 * through BRAND_HINTS_BY_KEY instead (see resolveIconByKey), since that
 * pool is generated separately and far larger. */
const ICON_BY_KEY = new Map<string, ResolvedIcon>();
for (const g of GENERIC_ICONS) {
  ICON_BY_KEY.set(g.key, { kind: "generic", Icon: g.icon });
}
for (const [name, Icon] of Object.entries(CATEGORY_ICONS)) {
  ICON_BY_KEY.set(CATEGORY_KEYS[name], { kind: "generic", Icon });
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
 * than trying to sort ~1,994 icons into the app's 6 item categories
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
