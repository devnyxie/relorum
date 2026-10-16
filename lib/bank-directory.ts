import type { ASPSP } from "@/lib/bank-api";
import { rankedBanks, REVOLUT } from "@/lib/bank-brands";

export const TOP_BANKS_SHOWN = 10;

export interface BankTile {
  name: string;
  // Bundled logo, or null for an ASPSP we have no brand for - the UI then
  // shows a generic bank icon instead of guessing at one.
  logo: string | null;
  aspsp: ASPSP;
}

export interface BankDirectory {
  top: BankTile[];
  // Alphabetical; ranked banks that missed the top keep their logos.
  other: BankTile[];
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

// The bundled logo for a connected bank, by its ASPSP name.
export function bankLogoFor(aspspName: string, country: string): string | null {
  return rankedBanks(country).find((b) => b.aliases.some((alias) => matchesAlias(aspspName, alias)))?.logo ?? null;
}

// Only banks Enable Banking actually lists become tiles, each resolved to its
// exact ASPSP so "Connect" targets the `name`/`country` it expects. The top
// is the country's ranking cut at ten, with Revolut always kept in it when
// listed. Every other ASPSP (including test ones like "Mock ASPSP") stays
// reachable under its real name - as a tile too when the whole country fits
// in the grid, since a search over a handful of banks only hides them.
export function bankDirectoryFor(country: string, aspsps: ASPSP[]): BankDirectory {
  const unclaimed = new Set(aspsps);
  const listed: BankTile[] = [];
  for (const bank of rankedBanks(country)) {
    const match = [...unclaimed].find((a) => bank.aliases.some((alias) => matchesAlias(a.name, alias)));
    if (!match) continue;
    unclaimed.delete(match);
    listed.push({ name: bank.name, logo: bank.logo, aspsp: match });
  }
  const unranked = [...unclaimed]
    .map((aspsp) => ({ name: aspsp.name, logo: null, aspsp }))
    .sort((a, b) => a.name.localeCompare(b.name));

  if (aspsps.length <= TOP_BANKS_SHOWN) return { top: [...listed, ...unranked], other: [] };

  let top = listed.slice(0, TOP_BANKS_SHOWN);
  const revolut = listed.find((t) => t.name === REVOLUT.name);
  if (revolut && !top.includes(revolut)) top = [...top.slice(0, TOP_BANKS_SHOWN - 1), revolut];

  const other = [...listed.filter((t) => !top.includes(t)), ...unranked].sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  return { top, other };
}
