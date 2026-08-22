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
} from "@icons-pack/react-simple-icons";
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
import type { Item, ItemType } from "./jinsei";

export type BrandIconComponent = typeof SiNetflix;

/**
 * Curated static brand set (@icons-pack/react-simple-icons). Simple Icons
 * has dropped a handful of well-known consumer brands (Amazon, Disney+,
 * Adobe, Slack, Microsoft, Hulu, Xbox...) after trademark takedown
 * requests, so those fall through to the category/keyword tier below
 * instead — see .log/03-icon-system.md for the live-logo upgrade path.
 */
const BRAND_ICONS: { keywords: string[]; icon: BrandIconComponent }[] = [
  { keywords: ["netflix"], icon: SiNetflix },
  { keywords: ["spotify"], icon: SiSpotify },
  { keywords: ["icloud"], icon: SiIcloud },
  { keywords: ["apple music"], icon: SiApplemusic },
  { keywords: ["apple tv"], icon: SiAppletv },
  { keywords: ["apple arcade"], icon: SiApplearcade },
  { keywords: ["apple news"], icon: SiApplenews },
  { keywords: ["apple podcasts"], icon: SiApplepodcasts },
  { keywords: ["youtube music"], icon: SiYoutubemusic },
  { keywords: ["youtube tv"], icon: SiYoutubetv },
  { keywords: ["youtube"], icon: SiYoutube },
  { keywords: ["hbo", "hbo max"], icon: SiHbomax },
  { keywords: ["playstation", "ps plus", "ps+"], icon: SiPlaystation },
  { keywords: ["steam"], icon: SiSteam },
  { keywords: ["paypal"], icon: SiPaypal },
  { keywords: ["patreon"], icon: SiPatreon },
  { keywords: ["audible"], icon: SiAudible },
  { keywords: ["duolingo"], icon: SiDuolingo },
  { keywords: ["figma"], icon: SiFigma },
  { keywords: ["zoom"], icon: SiZoom },
  { keywords: ["crunchyroll"], icon: SiCrunchyroll },
  { keywords: ["vimeo"], icon: SiVimeo },
  { keywords: ["twitch"], icon: SiTwitch },
  { keywords: ["airbnb"], icon: SiAirbnb },
  { keywords: ["uber"], icon: SiUber },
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
  { keywords: ["google play"], icon: SiGoogleplay },
  { keywords: ["todoist"], icon: SiTodoist },
  { keywords: ["grammarly"], icon: SiGrammarly },
  { keywords: ["evernote"], icon: SiEvernote },
  { keywords: ["discord"], icon: SiDiscord },
  { keywords: ["vercel"], icon: SiVercel },
  { keywords: ["github"], icon: SiGithub },
  { keywords: ["notion"], icon: SiNotion },
  { keywords: ["dropbox"], icon: SiDropbox },
  { keywords: ["deezer"], icon: SiDeezer },
  { keywords: ["tidal"], icon: SiTidal },
  { keywords: ["soundcloud"], icon: SiSoundcloud },
  { keywords: ["skillshare"], icon: SiSkillshare },
  { keywords: ["coursera"], icon: SiCoursera },
  { keywords: ["udemy"], icon: SiUdemy },
  { keywords: ["peloton"], icon: SiPeloton },
  { keywords: ["strava"], icon: SiStrava },
  { keywords: ["headspace"], icon: SiHeadspace },
  { keywords: ["medium"], icon: SiMedium },
  { keywords: ["substack"], icon: SiSubstack },
  { keywords: ["venmo"], icon: SiVenmo },
  { keywords: ["wise"], icon: SiWise },
  { keywords: ["revolut"], icon: SiRevolut },
  { keywords: ["cash app", "cashapp"], icon: SiCashapp },
  { keywords: ["robinhood"], icon: SiRobinhood },
  { keywords: ["coinbase"], icon: SiCoinbase },
  { keywords: ["fitbit"], icon: SiFitbit },
  { keywords: ["garmin"], icon: SiGarmin },
  { keywords: ["tinder"], icon: SiTinder },
  { keywords: ["framer"], icon: SiFramer },
  { keywords: ["webflow"], icon: SiWebflow },
  { keywords: ["squarespace"], icon: SiSquarespace },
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
  { keywords: ["miro"], icon: SiMiro },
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

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  Household: ShoppingBag,
  "Health & care": HeartPulse,
  Digital: Wifi,
  "Home & tech": Package,
  Finance: Landmark,
  Transport: Car,
};

const TYPE_ICON_FALLBACK: Record<ItemType, LucideIcon> = {
  consumable: ShoppingBag,
  subscription: CreditCard,
  durable: Package,
  obligation: Bell,
};

export type ResolvedIcon =
  | { kind: "brand"; Icon: BrandIconComponent }
  | { kind: "generic"; Icon: LucideIcon };

function findByKeyword<T>(
  name: string,
  entries: { keywords: string[]; icon: T }[],
): T | null {
  const lower = name.toLowerCase();
  for (const entry of entries) {
    if (entry.keywords.some((k) => lower.includes(k))) return entry.icon;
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
  const brand = findByKeyword(item.name, BRAND_ICONS);
  if (brand) return { kind: "brand", Icon: brand };

  const keyword = findByKeyword(item.name, KEYWORD_ICONS);
  if (keyword) return { kind: "generic", Icon: keyword };

  const category = CATEGORY_ICONS[item.category];
  if (category) return { kind: "generic", Icon: category };

  return { kind: "generic", Icon: TYPE_ICON_FALLBACK[item.type] };
}
