# Icon system

## What was chosen: static curated set

`lib/icon-map.ts` + `components/jinsei/item-icon.tsx`. No network
calls, no API keys, works offline. Resolution order, always returns
something (never a blank/broken icon):

1. **Brand match** — case-insensitive keyword match against
   `item.name` (e.g. "netflix", "spotify", "icloud") against a curated
   list backed by `@icons-pack/react-simple-icons`. Rendered in the
   brand's own official color (`color="default"` — the component's
   default prop is actually `currentColor`, the literal string
   `"default"` is what makes it use the brand hex) on a neutral card
   background, so logos read correctly rather than getting tinted.
2. **Keyword match** — a second keyword list (`coffee`, `water
   filter`, `toothpaste`, `rent`, `gym`, ...) mapped to generic
   `lucide-react` icons, for consumables/durables/obligations that
   don't have a brand.
3. **Category fallback** — one icon per `CATEGORIES` entry.
4. **Type fallback** — the original generic `TYPE_META`-adjacent icon
   (shopping bag / credit card / package / bell) as the last resort.

`ItemIcon` renders whichever tier matched as a tinted rounded-square
tile, sized via a `sm | md | lg | xl` scale, used everywhere an item
appears: sidebar Upcoming list, Items grid/list, Home due-soon
list/cards, the Wallet Stack deck, `DetailPanel` header, the command
palette, and live in the Add Item modal as you type a name.

## Known gap: Simple Icons has dropped some big brands

Simple Icons has removed several well-known consumer brands after
trademark takedown requests — confirmed missing in this version
(13.15.1): **Amazon, Disney+, Adobe, Slack, Microsoft, Hulu, Xbox,
Nintendo, LinkedIn, Peacock, Canva, generic Google/Microsoft**. Those
fall through to the category/keyword tier, which is graceful but means
e.g. "Amazon Prime" won't get its real logo today. This is inherent to
the static-set approach and was an explicit, known tradeoff when
choosing it over the live-resolution option below.

## Not built (yet): live resolution chain

The user's own uncommitted `README.md` draft (see `git diff
README.md` — not committed as of this writing) had already sketched a
richer chain, named `resolveItemVisual`:

> custom upload → catalog-scraped image → Unsplash suggestion
> (consumable/durable only, cached by search term) → logo.dev for
> subscriptions → category icon fallback. Never a broken image.

This covers *any* company/product, not just what's in a bundled icon
package — real upgrade over the static set, especially for
Amazon/Disney+/etc. It wasn't built this round because:

- It needs two free-tier API keys (Unsplash, logo.dev) plus live
  network calls — real infra to configure, not zero-config.
- `custom upload` and `catalog-scraped image` need the Go backend's
  catalog tables (currently just commented-out schema in
  `server/db/migrations/00001_init_schema.sql`) to exist first.

**Upgrade path**: once the backend catalog exists, replace
`resolveItemIcon` in `lib/icon-map.ts` with the full chain — keep the
static brand/category/type tiers as the final fallback rungs (they're
still useful, e.g. logo.dev has no reason to know about "Toothpaste").
`ItemIcon` already isolates every call site behind one component, so
swapping the resolution logic behind it shouldn't require touching
call sites at all.

## A pitfall hit while building this

The keyword matcher does plain substring matching, which caused a real
bug: `hbo`/`max` as two separate keywords for HBO Max meant any item
whose name contained "max" (e.g. seed data's "Contact lenses **Pro
Max**") matched the HBO logo. Fixed by requiring the fuller phrase
("hbo max") rather than the bare "max". Worth keeping in mind when
adding more brand keywords — prefer specific multi-word phrases over
short/common single words (a similar risk exists for e.g. "steam" vs.
a hypothetical "steam cleaner" household item).
