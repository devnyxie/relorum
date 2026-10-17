import { normalizeForSearch } from "./utils";

/**
 * How much of a name a phrase has to account for before it counts as a match.
 * - "anywhere": the phrase can sit anywhere in the name ("Sklep Carrefour Express").
 * - "leading": the phrase has to open the name ("DPD Pickup", not "Apteka DPD").
 * - "whole": the phrase has to be the whole name, apart from noise like store
 *   numbers and legal forms ("Orange Polska S.A.", not "Kuchnia Marche Express").
 */
export type Strictness = "anywhere" | "leading" | "whole";

export interface Phrase<T> {
  text: string;
  strictness: Strictness;
  value: T;
}

// Tokens that say nothing about who a merchant is: legal forms, country
// suffixes and web addresses ("www.helios.pl").
const NOISE = new Set([
  "sp", "spolka", "sa", "gmbh", "ltd", "inc", "llc", "plc", "ag", "bv", "nv", "sro",
  "polska", "poland",
  "www", "com", "pl", "eu", "net", "org", "cz", "de", "uk",
]);

// Covers brands written as several words in the name and one in the catalog,
// or the other way round: "Media Markt" / "MediaMarkt", "hbomax" / "HBO Max".
const MAX_SPAN = 4;

export function words(text: string): string[] {
  return normalizeForSearch(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

// Single letters are what "Sp. z o.o.", "S.A." and "K.101" leave behind -
// noise when deciding what a name opens with or consists of, but still part
// of brands like "X-kom" and "H&M".
function isNoise(word: string): boolean {
  return word.length < 2 || /\d/.test(word) || NOISE.has(word);
}

const PARENTHETICAL = /\([^)]*\)/g;

/**
 * A name's words, the name itself first and its parenthetical notes after
 * ("Enea (electricity)"), and which of them identify it. A name made only of
 * noise ("H&M") is all identifying.
 */
function analyse(name: string) {
  const head = words(name.replace(PARENTHETICAL, " "));
  const all = [...head, ...(name.match(PARENTHETICAL) ?? []).flatMap(words)];
  const real = all.map((w) => !isNoise(w));
  if (!real.slice(0, head.length).includes(true)) real.fill(true, 0, head.length);
  const first = real.indexOf(true);
  const last = real.lastIndexOf(true, head.length - 1);
  return { all, real, first, last };
}

interface Hit<T> {
  value: T;
  whole: boolean;
  start: number;
  span: number;
  order: number;
}

export interface NameMatcher<T> {
  /** The single best match, or null. */
  best(name: string): T | null;
  /** Every match, best first, each value once. */
  all(name: string): T[];
}

/**
 * Matches names against a phrase list by whole words, compared without case,
 * accents or spacing. A phrase listed earlier wins a tie.
 */
export function createNameMatcher<T>(phrases: Phrase<T>[]): NameMatcher<T> {
  const byKey = new Map<string, { phrase: Phrase<T>; order: number }[]>();
  phrases.forEach((phrase, order) => {
    const key = words(phrase.text).join("");
    if (!key) return;
    const list = byKey.get(key) ?? [];
    list.push({ phrase, order });
    byKey.set(key, list);
  });

  function hits(name: string): Hit<T>[] {
    const { all, real, first, last } = analyse(name);
    const found: Hit<T>[] = [];
    for (let start = 0; start < all.length; start++) {
      let key = "";
      let identifying = false;
      for (let end = start; end < Math.min(all.length, start + MAX_SPAN); end++) {
        key += all[end];
        identifying ||= real[end];
        if (!identifying) continue;
        const span = end - start + 1;
        const whole = start <= first && end === last;
        for (const { phrase, order } of byKey.get(key) ?? []) {
          const fits =
            phrase.strictness === "anywhere" ||
            (phrase.strictness === "leading" && start <= first) ||
            whole;
          if (fits) found.push({ value: phrase.value, whole, start, span, order });
        }
      }
    }
    return found.sort(
      (a, b) => Number(b.whole) - Number(a.whole) || a.start - b.start || b.span - a.span || a.order - b.order,
    );
  }

  return {
    best: (name) => hits(name)[0]?.value ?? null,
    all: (name) => [...new Set(hits(name).map((h) => h.value))],
  };
}
