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

export interface PolandBankTile {
  bank: PolandBank;
  aspsp: ASPSP | null;
}

// Resolves each curated bank to the matching entry in the ASPSP list Enable
// Banking actually returned for PL, so the "Connect" button targets the
// exact `name`/`country` Enable Banking expects for that market.
export function matchPolandBanks(aspsps: ASPSP[]): PolandBankTile[] {
  const matched = POLAND_TOP_BANKS.map((bank) => ({
    bank,
    aspsp: aspsps.find((a) => bank.aliases.some((alias) => normalize(a.name).includes(alias))) ?? null,
  }));

  if (matched.some((m) => m.aspsp !== null) || aspsps.length !== 1) return matched;

  // Enable Banking's sandbox exposes a single dummy ASPSP ("Mock PL") in
  // place of the real Polish banks, so none of the curated aliases match -
  // but the sandbox walks through the same consent flow no matter which
  // ASPSP name is sent, so route every tile to it. This keeps local dev
  // panels showing the real top-10 banks instead of one generic "Mock PL"
  // entry, without pretending any tile is a live connection to that bank.
  const sandboxASPSP = aspsps[0];
  return matched.map((m) => ({ ...m, aspsp: sandboxASPSP }));
}
