import type { ASPSP } from "@/lib/bank-api";
import { popularBanks } from "@/lib/bank-brands";
import { BANK_COUNTRIES } from "@/lib/regions";

// Banks curated for the connect-bank panel so it reads as a real bank picker
// instead of Enable Banking's raw, unsorted ASPSP dump. Logos are bundled
// locally (public/banks/) rather than hotlinked, since Enable Banking's
// sandbox has no logos to serve at all.
export interface FeaturedBank {
  name: string;
  logo: string;
  // Lowercase, diacritic-free substrings matched against the live ASPSP
  // name Enable Banking returns for this market - not a guessed exact
  // string, since that naming isn't publicly documented and may vary.
  aliases: string[];
  candidate?: boolean;
}

// Licensed in Lithuania but serving every EEA market through that one ASPSP,
// which the backend adds to each market's list (server/bank/directory.go).
// UK customers belong to a separate entity Enable Banking lists natively.
const REVOLUT: FeaturedBank = { name: "Revolut", logo: "/banks/revolut.svg", aliases: ["revolut"] };
const REVOLUT_MARKETS = new Set<string>(BANK_COUNTRIES.filter((c) => c !== "GB"));

// Poland's largest retail banks by assets, with Revolut placed among them
// for its user base rather than its balance sheet.
const POLAND_BANKS: FeaturedBank[] = [
  { name: "PKO Bank Polski", logo: "/banks/pko.svg", aliases: ["pko"] },
  { name: "Bank Pekao", logo: "/banks/pekao.svg", aliases: ["pekao"] },
  {
    // Erste Group acquired Banco Santander's controlling stake in Santander
    // Bank Polska (Jan 2026) and rebranded it Erste Bank Polska (Apr 2026) -
    // matching both names covers the ASPSP feed regardless of which name it
    // still reports post-rebrand.
    name: "Erste Bank Polska",
    logo: "/banks/erste.svg",
    aliases: ["erste", "santander"],
  },
  { name: "ING Bank Śląski", logo: "/banks/ing.svg", aliases: ["ing bank slaski", "ing"] },
  { name: "mBank", logo: "/banks/mbank.svg", aliases: ["mbank"] },
  REVOLUT,
  { name: "BNP Paribas Bank Polska", logo: "/banks/bnp-paribas.svg", aliases: ["bnp paribas", "bnp"] },
  { name: "Bank Millennium", logo: "/banks/millennium.svg", aliases: ["millennium"] },
  { name: "Alior Bank", logo: "/banks/alior.svg", aliases: ["alior"] },
  {
    name: "Credit Agricole Bank Polska",
    logo: "/banks/credit-agricole.svg",
    aliases: ["credit agricole"],
  },
  { name: "Citi Handlowy", logo: "/banks/citi-handlowy.svg", aliases: ["citi handlowy", "handlowy"] },
];

// Elsewhere the leading banks are only candidates: shown when Enable Banking
// returns a match, skipped otherwise.
const MAX_CANDIDATES_SHOWN = 5;

export function featuredBanks(country: string): FeaturedBank[] {
  if (country === "PL") return POLAND_BANKS;
  const candidates = popularBanks(country).map((bank) => ({ ...bank, candidate: true }));
  return REVOLUT_MARKETS.has(country) ? [...candidates, REVOLUT] : candidates;
}

function normalize(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

// Word-boundary match so a short alias like "ing" can't claim "Banking".
function matchesAlias(aspspName: string, alias: string): boolean {
  const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(normalize(aspspName));
}

export interface BankTile {
  name: string;
  // Bundled local asset path, or null for an ASPSP with no curated logo -
  // the tile then renders a generic icon instead of guessing at one.
  logo: string | null;
  aspsp: ASPSP | null;
}

export interface BankDirectory {
  featured: BankTile[];
  others: BankTile[];
}

// Featured banks are each resolved to the matching entry in the ASPSP list
// Enable Banking actually returned, so "Connect" targets the exact
// `name`/`country` it expects. A featured bank it didn't return stays as a
// disabled tile rather than being pointed at the wrong ASPSP. Every other
// ASPSP (including Enable Banking's own test ones, e.g. "Mock ASPSP") is
// listed under its real name - never silently dropped, and never disguised
// as a featured bank.
export function bankDirectoryFor(country: string, aspsps: ASPSP[]): BankDirectory {
  const unclaimed = new Set(aspsps);
  const featured: BankTile[] = [];
  let candidatesShown = 0;
  for (const bank of featuredBanks(country)) {
    if (bank.candidate && candidatesShown >= MAX_CANDIDATES_SHOWN) continue;
    const match =
      [...unclaimed].find((a) => bank.aliases.some((alias) => matchesAlias(a.name, alias))) ?? null;
    if (bank.candidate && !match) continue;
    if (bank.candidate) candidatesShown++;
    if (match) unclaimed.delete(match);
    featured.push({ name: bank.name, logo: bank.logo, aspsp: match });
  }

  const others = [...unclaimed]
    .map((aspsp) => ({ name: aspsp.name, logo: null, aspsp }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return { featured, others };
}
