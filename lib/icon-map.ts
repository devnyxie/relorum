import {
  SiNetflix,
  SiSpotify,
  SiIcloud,
  SiApplemusic,
  SiAppletv,
  SiApplearcade,
  SiApplenews,
  SiApplepodcasts,
  SiYoutube,
  SiYoutubemusic,
  SiYoutubetv,
  SiHbomax,
  SiPlaystation,
  SiSteam,
  SiPaypal,
  SiPatreon,
  SiAudible,
  SiDuolingo,
  SiFigma,
  SiZoom,
  SiCrunchyroll,
  SiVimeo,
  SiTwitch,
  SiAirbnb,
  SiUber,
  SiLyft,
  SiDoordash,
  SiInstacart,
  SiNordvpn,
  SiExpressvpn,
  SiProtonvpn,
  SiSurfshark,
  SiLastpass,
  SiBitwarden,
  SiGoogledrive,
  SiGoogleplay,
  SiTodoist,
  SiGrammarly,
  SiEvernote,
  SiDiscord,
  SiVercel,
  SiGithub,
  SiNotion,
  SiDropbox,
  SiDeezer,
  SiTidal,
  SiSoundcloud,
  SiSkillshare,
  SiCoursera,
  SiUdemy,
  SiPeloton,
  SiStrava,
  SiHeadspace,
  SiMedium,
  SiSubstack,
  SiVenmo,
  SiWise,
  SiRevolut,
  SiCashapp,
  SiRobinhood,
  SiCoinbase,
  SiFitbit,
  SiGarmin,
  SiTinder,
  SiFramer,
  SiWebflow,
  SiSquarespace,
  SiWordpress,
  SiShopify,
  SiEtsy,
  SiCloudflare,
  SiDigitalocean,
  Si1password,
  SiSetapp,
  SiRaycast,
  SiLinear,
  SiAsana,
  SiTrello,
  SiJira,
  SiMiro,
  SiClaude,
} from "@icons-pack/react-simple-icons";
import { createElement, type ComponentType, type SVGProps } from "react";
import AmazonPrimeSvg from "@thesvg/react/amazon-prime";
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
import { CATEGORIES, type Item, type ItemType } from "./domain";

export type BrandIconComponent = typeof SiNetflix;

/**
 * Adapts a `@thesvg/react` icon (plain `SVGProps`, no brand-color toggle)
 * to the `{ color, size }` calling convention every Simple Icons component
 * uses, so both sources can live in one BRAND_ICONS list. thesvg icons
 * already bake their brand color into the SVG (hardcoded path fills, or a
 * single-color `currentColor` shape that reads fine against this app's
 * light-on-dark text color) — so `color` is dropped rather than mapped;
 * only `size` needs translating to `width`/`height`.
 */
function adaptThesvgIcon(
  Icon: ComponentType<SVGProps<SVGSVGElement>>,
): BrandIconComponent {
  function Adapted({ size }: { color?: string; size?: number }) {
    return createElement(Icon, { width: size, height: size });
  }
  return Adapted as unknown as BrandIconComponent;
}

const AmazonPrime = adaptThesvgIcon(AmazonPrimeSvg);

/**
 * Curated static brand set. Primarily @icons-pack/react-simple-icons, with
 * a handful of brands Simple Icons dropped after trademark takedown
 * requests (Amazon among them) backed by @thesvg/react instead — see
 * context/03-icon-system.md. thesvg's own coverage isn't as complete as
 * its docs suggest: most of the other dropped brands (Disney+ excepted)
 * aren't in the published npm package despite being listed on thesvg.org,
 * and at least one asset that is published (`amazon`, the plain wordmark)
 * ships with a broken viewBox upstream (paths on a ~600-unit canvas
 * declared as a 24x24 viewBox — renders as a giant clipped blob). Verified
 * by rendering each candidate to a PNG before wiring it in here, not by
 * trusting the package's types. `amazon-prime` is what's used below — it
 * renders correctly and is recognizably Amazon.
 *
 * `key` is a stable, hand-written identifier (never derived from
 * `keywords` at runtime) — it round-trips through the API/DB as
 * `Item.iconKey` once a user explicitly picks an icon in IconPickerModal,
 * so it must never silently shift if this array is reordered or a
 * keyword edited later.
 */
const BRAND_ICONS: {
  key: string;
  keywords: string[];
  icon: BrandIconComponent;
  /**
   * True if this brand's official color is too close to `--card`
   * (`#1c1c1f`) to read on it — e.g. Uber and GitHub's near-black, Notion
   * and Vercel's pure black. `ItemIcon` renders these on a light chip
   * instead. Determined via WCAG contrast ratio against `--card`
   * (flagged below ~2:1 — well under the 3:1 non-text AA bar), not
   * eyeballed — recompute if a brand's official color ever changes.
   */
  lowContrast?: boolean;
}[] = [
  { key: "brand:netflix", keywords: ["netflix"], icon: SiNetflix },
  { key: "brand:spotify", keywords: ["spotify"], icon: SiSpotify },
  { key: "brand:icloud", keywords: ["icloud"], icon: SiIcloud },
  { key: "brand:apple-music", keywords: ["apple music"], icon: SiApplemusic },
  { key: "brand:apple-tv", keywords: ["apple tv"], icon: SiAppletv, lowContrast: true },
  { key: "brand:apple-arcade", keywords: ["apple arcade"], icon: SiApplearcade, lowContrast: true },
  { key: "brand:apple-news", keywords: ["apple news"], icon: SiApplenews },
  { key: "brand:apple-podcasts", keywords: ["apple podcasts"], icon: SiApplepodcasts },
  { key: "brand:youtube-music", keywords: ["youtube music"], icon: SiYoutubemusic },
  { key: "brand:youtube-tv", keywords: ["youtube tv"], icon: SiYoutubetv },
  { key: "brand:youtube", keywords: ["youtube"], icon: SiYoutube },
  { key: "brand:hbo-max", keywords: ["hbo", "hbo max"], icon: SiHbomax, lowContrast: true },
  { key: "brand:playstation", keywords: ["playstation", "ps plus", "ps+"], icon: SiPlaystation },
  { key: "brand:steam", keywords: ["steam"], icon: SiSteam, lowContrast: true },
  { key: "brand:paypal", keywords: ["paypal"], icon: SiPaypal, lowContrast: true },
  { key: "brand:patreon", keywords: ["patreon"], icon: SiPatreon, lowContrast: true },
  { key: "brand:audible", keywords: ["audible"], icon: SiAudible },
  { key: "brand:duolingo", keywords: ["duolingo"], icon: SiDuolingo },
  { key: "brand:figma", keywords: ["figma"], icon: SiFigma },
  { key: "brand:zoom", keywords: ["zoom"], icon: SiZoom },
  { key: "brand:crunchyroll", keywords: ["crunchyroll"], icon: SiCrunchyroll },
  { key: "brand:vimeo", keywords: ["vimeo"], icon: SiVimeo },
  { key: "brand:twitch", keywords: ["twitch"], icon: SiTwitch },
  { key: "brand:airbnb", keywords: ["airbnb"], icon: SiAirbnb },
  { key: "brand:uber", keywords: ["uber"], icon: SiUber, lowContrast: true },
  { key: "brand:amazon-prime", keywords: ["amazon", "amazon prime"], icon: AmazonPrime },
  { key: "brand:lyft", keywords: ["lyft"], icon: SiLyft },
  { key: "brand:doordash", keywords: ["doordash"], icon: SiDoordash },
  { key: "brand:instacart", keywords: ["instacart"], icon: SiInstacart },
  { key: "brand:nordvpn", keywords: ["nordvpn"], icon: SiNordvpn },
  { key: "brand:expressvpn", keywords: ["expressvpn"], icon: SiExpressvpn },
  { key: "brand:protonvpn", keywords: ["protonvpn", "proton vpn"], icon: SiProtonvpn },
  { key: "brand:surfshark", keywords: ["surfshark"], icon: SiSurfshark },
  { key: "brand:lastpass", keywords: ["lastpass"], icon: SiLastpass },
  { key: "brand:bitwarden", keywords: ["bitwarden"], icon: SiBitwarden },
  { key: "brand:1password", keywords: ["1password"], icon: Si1password },
  { key: "brand:google-drive", keywords: ["google drive"], icon: SiGoogledrive },
  { key: "brand:google-play", keywords: ["google play"], icon: SiGoogleplay, lowContrast: true },
  { key: "brand:todoist", keywords: ["todoist"], icon: SiTodoist },
  { key: "brand:grammarly", keywords: ["grammarly"], icon: SiGrammarly },
  { key: "brand:evernote", keywords: ["evernote"], icon: SiEvernote },
  { key: "brand:discord", keywords: ["discord"], icon: SiDiscord },
  { key: "brand:vercel", keywords: ["vercel"], icon: SiVercel, lowContrast: true },
  { key: "brand:github", keywords: ["github"], icon: SiGithub, lowContrast: true },
  { key: "brand:notion", keywords: ["notion"], icon: SiNotion, lowContrast: true },
  { key: "brand:dropbox", keywords: ["dropbox"], icon: SiDropbox },
  { key: "brand:deezer", keywords: ["deezer"], icon: SiDeezer },
  { key: "brand:tidal", keywords: ["tidal"], icon: SiTidal, lowContrast: true },
  { key: "brand:soundcloud", keywords: ["soundcloud"], icon: SiSoundcloud },
  { key: "brand:skillshare", keywords: ["skillshare"], icon: SiSkillshare },
  { key: "brand:coursera", keywords: ["coursera"], icon: SiCoursera },
  { key: "brand:udemy", keywords: ["udemy"], icon: SiUdemy },
  { key: "brand:peloton", keywords: ["peloton"], icon: SiPeloton, lowContrast: true },
  { key: "brand:strava", keywords: ["strava"], icon: SiStrava },
  { key: "brand:headspace", keywords: ["headspace"], icon: SiHeadspace },
  { key: "brand:medium", keywords: ["medium"], icon: SiMedium, lowContrast: true },
  { key: "brand:substack", keywords: ["substack"], icon: SiSubstack },
  { key: "brand:venmo", keywords: ["venmo"], icon: SiVenmo },
  { key: "brand:wise", keywords: ["wise"], icon: SiWise },
  { key: "brand:revolut", keywords: ["revolut"], icon: SiRevolut, lowContrast: true },
  { key: "brand:cash-app", keywords: ["cash app", "cashapp"], icon: SiCashapp },
  { key: "brand:robinhood", keywords: ["robinhood"], icon: SiRobinhood },
  { key: "brand:coinbase", keywords: ["coinbase"], icon: SiCoinbase },
  { key: "brand:fitbit", keywords: ["fitbit"], icon: SiFitbit },
  { key: "brand:garmin", keywords: ["garmin"], icon: SiGarmin, lowContrast: true },
  { key: "brand:tinder", keywords: ["tinder"], icon: SiTinder },
  { key: "brand:framer", keywords: ["framer"], icon: SiFramer },
  { key: "brand:webflow", keywords: ["webflow"], icon: SiWebflow },
  { key: "brand:squarespace", keywords: ["squarespace"], icon: SiSquarespace, lowContrast: true },
  { key: "brand:wordpress", keywords: ["wordpress"], icon: SiWordpress },
  { key: "brand:shopify", keywords: ["shopify"], icon: SiShopify },
  { key: "brand:etsy", keywords: ["etsy"], icon: SiEtsy },
  { key: "brand:cloudflare", keywords: ["cloudflare"], icon: SiCloudflare },
  { key: "brand:digitalocean", keywords: ["digitalocean", "digital ocean"], icon: SiDigitalocean },
  { key: "brand:setapp", keywords: ["setapp"], icon: SiSetapp },
  { key: "brand:raycast", keywords: ["raycast"], icon: SiRaycast },
  { key: "brand:linear", keywords: ["linear"], icon: SiLinear },
  { key: "brand:asana", keywords: ["asana"], icon: SiAsana },
  { key: "brand:trello", keywords: ["trello"], icon: SiTrello },
  { key: "brand:jira", keywords: ["jira"], icon: SiJira },
  { key: "brand:miro", keywords: ["miro"], icon: SiMiro, lowContrast: true },
  { key: "brand:claude", keywords: ["claude"], icon: SiClaude },
];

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
  | { kind: "brand"; Icon: BrandIconComponent; lowContrast?: boolean }
  | { kind: "generic"; Icon: LucideIcon };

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

/**
 * Resolves the best icon for an item: brand logo → keyword-matched product
 * icon → category icon → generic type icon. Always returns something —
 * never a blank/broken icon.
 */
export function resolveItemIcon(
  item: Pick<Item, "name" | "category" | "type">,
): ResolvedIcon {
  const brand = findEntryByKeyword(item.name, BRAND_ICONS);
  if (brand) {
    return { kind: "brand", Icon: brand.icon, lowContrast: brand.lowContrast };
  }

  const generic = findEntryByKeyword(item.name, GENERIC_ICONS);
  if (generic) return { kind: "generic", Icon: generic.icon };

  const category = CATEGORY_ICONS[item.category];
  if (category) return { kind: "generic", Icon: category };

  return { kind: "generic", Icon: TYPE_ICON_FALLBACK[item.type] };
}

/** key -> ResolvedIcon, built once at module load - the reverse of every
 * catalog lookup above, since everything feeding it is static. */
const ICON_BY_KEY = new Map<string, ResolvedIcon>();
for (const b of BRAND_ICONS) {
  ICON_BY_KEY.set(b.key, { kind: "brand", Icon: b.icon, lowContrast: b.lowContrast });
}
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
  return ICON_BY_KEY.get(key);
}

export interface IconCatalogItem {
  key: string;
  label: string;
  resolved: ResolvedIcon;
  keywords: string[];
}

function titleCase(s: string): string {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Grouped catalog for IconPickerModal's browsable/searchable grid -
 * computed once at module load (every input is static). Sections mirror
 * `CATEGORIES` (lib/domain.ts) - the same taxonomy items are already
 * categorized into elsewhere in the app - rather than the ad-hoc
 * purpose-based groupings `GENERIC_ICONS` used to be flattened into. Each
 * category section ends with that category's own fallback icon
 * (`CATEGORY_ICONS`), so the icon `resolveItemIcon` would fall back to
 * automatically is also directly pickable.
 */
export function getIconCatalog(): { section: string; items: IconCatalogItem[] }[] {
  const sections: { section: string; items: IconCatalogItem[] }[] = [
    {
      section: "Brands",
      items: BRAND_ICONS.map((b) => ({
        key: b.key,
        label: titleCase(b.keywords[0]),
        resolved: { kind: "brand", Icon: b.icon, lowContrast: b.lowContrast },
        keywords: b.keywords,
      })),
    },
  ];

  for (const { name } of CATEGORIES) {
    const items: IconCatalogItem[] = GENERIC_ICONS.filter((g) => g.category === name).map((g) => ({
      key: g.key,
      label: titleCase(g.keywords[0]),
      resolved: { kind: "generic", Icon: g.icon },
      keywords: [...g.keywords, ...(g.tags ?? [])],
    }));
    items.push({
      key: CATEGORY_KEYS[name],
      label: name,
      resolved: { kind: "generic", Icon: CATEGORY_ICONS[name] },
      keywords: [name],
    });
    sections.push({ section: name, items });
  }

  return sections;
}
