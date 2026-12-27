import type { Wish } from "./wishes-api";

// Where a moved wish goes: right before or right after another one.
export type WishPlace = { before: string } | { after: string };

// Most wanted first, as the user ranked them.
export function byPosition(a: Wish, b: Wish): number {
  return a.position - b.position;
}

// Open wishes as ranked, then decided ones, newest first.
export function openThenDecided(a: Wish, b: Wish): number {
  if (a.outcome && b.outcome) return b.outcome.decidedOn.localeCompare(a.outcome.decidedOn);
  return Number(!!a.outcome) - Number(!!b.outcome) || byPosition(a, b);
}

// What moving id from its place in `from` to its place in `to` means next to
// its neighbours; null when it didn't move.
export function placeIn(from: string[], to: string[], id: string): WishPlace | null {
  const was = from.indexOf(id);
  const now = to.indexOf(id);
  if (was === now) return null;
  return now < was ? { before: to[now + 1] } : { after: to[now - 1] };
}

// The list with id moved and renumbered, as the server does it
// (server/wishes/order.go).
export function moveWish(wishes: Wish[], id: string, place: WishPlace): Wish[] {
  const ranked = [...wishes].sort(byPosition);
  const moved = ranked.find((w) => w.id === id);
  const rest = ranked.filter((w) => w.id !== id);
  const at = "before" in place ? rest.findIndex((w) => w.id === place.before) : rest.findIndex((w) => w.id === place.after) + 1;
  if (!moved || at < 0) return wishes;
  rest.splice(at, 0, moved);
  return rest.map((w, i) => ({ ...w, position: i + 1 }));
}
