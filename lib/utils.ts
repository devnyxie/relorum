import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// Registers the semantic sizes from globals.css so tailwind-merge doesn't
// mistake `text-footnote` for a text colour and drop one of two classes.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        {
          text: [
            'caption2', 'caption', 'footnote', 'callout', 'subhead', 'body', 'headline',
            'title3', 'title2', 'title1', 'display', 'hero',
          ],
        },
      ],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Strips diacritics for locale-tolerant substring search - e.g. "zabka"
// matches "Zabka", "lodz" matches "Lodz". Unicode NFD normalization
// decomposes most accented Latin letters into a base letter plus a
// separate combining mark (stripped via the escaped Unicode range below),
// but a few letters have no such decomposition and need an explicit map
// instead - Polish L-with-stroke chief among them, since this app's
// merchant data is Poland-specific (see server/merchants/seed.go).
const COMBINING_MARKS_RE = /[\u0300-\u036f]/g
const NO_DECOMPOSITION: Record<string, string> = { "\u0142": "l", "\u0111": "d", "\u00f8": "o" }
const NO_DECOMPOSITION_RE = /[\u0142\u0111\u00f8]/g

export function normalizeForSearch(value: string): string {
  return value
    .toLowerCase()
    .replace(NO_DECOMPOSITION_RE, (ch) => NO_DECOMPOSITION[ch])
    .normalize('NFD')
    .replace(COMBINING_MARKS_RE, '')
}
