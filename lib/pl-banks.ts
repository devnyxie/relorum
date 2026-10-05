import type { ASPSP } from "@/lib/bank-api";

// Poland's ten largest retail banks by assets, curated for the connect-bank
// panel so it reads as a real bank picker instead of Enable Banking's raw,
// unsorted ASPSP dump. Logos are bundled locally (public/banks/) rather than
// hotlinked, since Enable Banking's sandbox has no logos to serve at all.
export interface PolandBank {
  name: string;
  logo: string;
  // Lowercase, diacritic-free substrings matched against the live ASPSP
  // name Enable Banking returns for this market - not a guessed exact
  // string, since that naming isn't publicly documented and may vary.
  aliases: string[];
}

export const POLAND_TOP_BANKS: PolandBank[] = [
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

function normalize(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

export interface BankTile {
  name: string;
  // Bundled local asset path, or null for an ASPSP with no curated logo -
  // the tile then renders a generic icon instead of guessing at one.
  logo: string | null;
  aspsp: ASPSP | null;
}

// Resolves each curated bank to the matching entry in the ASPSP list Enable
// Banking actually returned for PL, so the "Connect" button targets the
// exact `name`/`country` Enable Banking expects for that market. Any ASPSP
// that isn't one of the curated real banks (Enable Banking's own test
// ASPSPs, e.g. "Mock ASPSP" in its PL sandbox, or a real bank not yet
// curated above) still needs a way to be connected to, so it gets its own
// tile labeled with its real name - never silently dropped, and never
// disguised as a live connection to one of the curated banks.
export function matchPolandBanks(aspsps: ASPSP[]): BankTile[] {
  const unclaimed = new Set(aspsps);
  const curated = POLAND_TOP_BANKS.map((bank) => {
    const match = aspsps.find((a) => bank.aliases.some((alias) => normalize(a.name).includes(alias))) ?? null;
    if (match) unclaimed.delete(match);
    return { name: bank.name, logo: bank.logo, aspsp: match };
  });

  const extra = [...unclaimed].map((aspsp) => ({ name: aspsp.name, logo: null, aspsp }));

  return [...curated, ...extra];
}

// Poland gets the curated, logo'd list; every other country lists what Enable
// Banking returns, by name.
export function bankTilesFor(country: string, aspsps: ASPSP[]): BankTile[] {
  if (country === "PL") return matchPolandBanks(aspsps);
  return aspsps
    .map((aspsp) => ({ name: aspsp.name, logo: null, aspsp }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
