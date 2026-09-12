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
  type LucideIcon,
} from "lucide-react";
import type { Item, ItemType } from "./domain";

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
 */
const BRAND_ICONS: {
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
  { keywords: ["netflix"], icon: SiNetflix },
  { keywords: ["spotify"], icon: SiSpotify },
  { keywords: ["icloud"], icon: SiIcloud },
  { keywords: ["apple music"], icon: SiApplemusic },
  { keywords: ["apple tv"], icon: SiAppletv, lowContrast: true },
  { keywords: ["apple arcade"], icon: SiApplearcade, lowContrast: true },
  { keywords: ["apple news"], icon: SiApplenews },
  { keywords: ["apple podcasts"], icon: SiApplepodcasts },
  { keywords: ["youtube music"], icon: SiYoutubemusic },
  { keywords: ["youtube tv"], icon: SiYoutubetv },
  { keywords: ["youtube"], icon: SiYoutube },
  { keywords: ["hbo", "hbo max"], icon: SiHbomax, lowContrast: true },
  { keywords: ["playstation", "ps plus", "ps+"], icon: SiPlaystation },
  { keywords: ["steam"], icon: SiSteam, lowContrast: true },
  { keywords: ["paypal"], icon: SiPaypal, lowContrast: true },
  { keywords: ["patreon"], icon: SiPatreon, lowContrast: true },
  { keywords: ["audible"], icon: SiAudible },
  { keywords: ["duolingo"], icon: SiDuolingo },
  { keywords: ["figma"], icon: SiFigma },
  { keywords: ["zoom"], icon: SiZoom },
  { keywords: ["crunchyroll"], icon: SiCrunchyroll },
  { keywords: ["vimeo"], icon: SiVimeo },
  { keywords: ["twitch"], icon: SiTwitch },
  { keywords: ["airbnb"], icon: SiAirbnb },
  { keywords: ["uber"], icon: SiUber, lowContrast: true },
  { keywords: ["amazon", "amazon prime"], icon: AmazonPrime },
  { keywords: ["lyft"], icon: SiLyft },
  { keywords: ["doordash"], icon: SiDoordash },
  { keywords: ["instacart"], icon: SiInstacart },
  { keywords: ["nordvpn"], icon: SiNordvpn },
  { keywords: ["expressvpn"], icon: SiExpressvpn },
  { keywords: ["protonvpn", "proton vpn"], icon: SiProtonvpn },
  { keywords: ["surfshark"], icon: SiSurfshark },
  { keywords: ["lastpass"], icon: SiLastpass },
  { keywords: ["bitwarden"], icon: SiBitwarden },
  { keywords: ["1password"], icon: Si1password },
  { keywords: ["google drive"], icon: SiGoogledrive },
  { keywords: ["google play"], icon: SiGoogleplay, lowContrast: true },
  { keywords: ["todoist"], icon: SiTodoist },
  { keywords: ["grammarly"], icon: SiGrammarly },
  { keywords: ["evernote"], icon: SiEvernote },
  { keywords: ["discord"], icon: SiDiscord },
  { keywords: ["vercel"], icon: SiVercel, lowContrast: true },
  { keywords: ["github"], icon: SiGithub, lowContrast: true },
  { keywords: ["notion"], icon: SiNotion, lowContrast: true },
  { keywords: ["dropbox"], icon: SiDropbox },
  { keywords: ["deezer"], icon: SiDeezer },
  { keywords: ["tidal"], icon: SiTidal, lowContrast: true },
  { keywords: ["soundcloud"], icon: SiSoundcloud },
  { keywords: ["skillshare"], icon: SiSkillshare },
  { keywords: ["coursera"], icon: SiCoursera },
  { keywords: ["udemy"], icon: SiUdemy },
  { keywords: ["peloton"], icon: SiPeloton, lowContrast: true },
  { keywords: ["strava"], icon: SiStrava },
  { keywords: ["headspace"], icon: SiHeadspace },
  { keywords: ["medium"], icon: SiMedium, lowContrast: true },
  { keywords: ["substack"], icon: SiSubstack },
  { keywords: ["venmo"], icon: SiVenmo },
  { keywords: ["wise"], icon: SiWise },
  { keywords: ["revolut"], icon: SiRevolut, lowContrast: true },
  { keywords: ["cash app", "cashapp"], icon: SiCashapp },
  { keywords: ["robinhood"], icon: SiRobinhood },
  { keywords: ["coinbase"], icon: SiCoinbase },
  { keywords: ["fitbit"], icon: SiFitbit },
  { keywords: ["garmin"], icon: SiGarmin, lowContrast: true },
  { keywords: ["tinder"], icon: SiTinder },
  { keywords: ["framer"], icon: SiFramer },
  { keywords: ["webflow"], icon: SiWebflow },
  { keywords: ["squarespace"], icon: SiSquarespace, lowContrast: true },
  { keywords: ["wordpress"], icon: SiWordpress },
  { keywords: ["shopify"], icon: SiShopify },
  { keywords: ["etsy"], icon: SiEtsy },
  { keywords: ["cloudflare"], icon: SiCloudflare },
  { keywords: ["digitalocean", "digital ocean"], icon: SiDigitalocean },
  { keywords: ["setapp"], icon: SiSetapp },
  { keywords: ["raycast"], icon: SiRaycast },
  { keywords: ["linear"], icon: SiLinear },
  { keywords: ["asana"], icon: SiAsana },
  { keywords: ["trello"], icon: SiTrello },
  { keywords: ["jira"], icon: SiJira },
  { keywords: ["miro"], icon: SiMiro, lowContrast: true },
  { keywords: ["claude"], icon: SiClaude },
];

/** Keyword → generic product icon, for consumables/durables with no brand logo. */
const KEYWORD_ICONS: { keywords: string[]; icon: LucideIcon }[] = [
  { keywords: ["coffee"], icon: Coffee },
  { keywords: ["water filter", "brita"], icon: Droplets },
  { keywords: ["air filter", "ac filter", "hvac"], icon: Wind },
  { keywords: ["soap", "detergent", "cleaner", "cleaning"], icon: SprayCan },
  { keywords: ["toothpaste", "toothbrush", "floss"], icon: Sparkles },
  { keywords: ["vitamin", "supplement"], icon: Pill },
  { keywords: ["contact lens", "lens"], icon: HeartPulse },
  { keywords: ["rent", "mortgage"], icon: Home },
  { keywords: ["car insurance", "auto insurance"], icon: Car },
  { keywords: ["gas", "fuel", "petrol"], icon: Fuel },
  { keywords: ["insurance"], icon: ShieldCheck },
  { keywords: ["bank", "loan", "tax"], icon: Landmark },
  { keywords: ["gym", "fitness", "membership"], icon: Dumbbell },
  { keywords: ["wifi", "internet", "broadband"], icon: Wifi },
  { keywords: ["electric", "power", "utility"], icon: Lightbulb },
  { keywords: ["battery", "batteries"], icon: Battery },
  { keywords: ["laundry", "clothing", "clothes"], icon: Shirt },
  { keywords: ["dog", "pet food", "cat litter", "pet"], icon: Dog },
  { keywords: ["diaper", "baby"], icon: Baby },
  { keywords: ["kitchen", "pan", "cookware"], icon: Utensils },
  { keywords: ["phone", "mobile"], icon: Smartphone },
  { keywords: ["laptop", "computer"], icon: Laptop },
  { keywords: ["repair", "maintenance", "tool"], icon: Wrench },
];

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  Household: ShoppingBag,
  "Health & care": HeartPulse,
  Digital: Wifi,
  "Home & tech": Package,
  Finance: Landmark,
  Transport: Car,
};

export const TYPE_ICON_FALLBACK: Record<ItemType, LucideIcon> = {
  consumable: ShoppingBag,
  subscription: CreditCard,
  durable: Package,
  obligation: Bell,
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

  const keyword = findEntryByKeyword(item.name, KEYWORD_ICONS);
  if (keyword) return { kind: "generic", Icon: keyword.icon };

  const category = CATEGORY_ICONS[item.category];
  if (category) return { kind: "generic", Icon: category };

  return { kind: "generic", Icon: TYPE_ICON_FALLBACK[item.type] };
}
