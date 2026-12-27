import type { NewWish, Wish } from "./wishes-api";

// Something to start a wish from.
export type WishIdea = Required<Pick<NewWish, "name" | "iconKey">>;

const IDEAS: WishIdea[] = [
  { name: "A trip", iconKey: "lucide:plane" },
  { name: "A new phone", iconKey: "lucide:smartphone" },
  { name: "For the home", iconKey: "lucide:sofa" },
  { name: "A gift", iconKey: "lucide:gift" },
];

// Enough ideas to fill `places` next to these wishes, none already wished for.
export function ideasBeside(wishes: Pick<Wish, "name">[], places: number): WishIdea[] {
  const taken = new Set(wishes.map((w) => w.name));
  return IDEAS.filter((idea) => !taken.has(idea.name)).slice(0, Math.max(0, places - wishes.length));
}
