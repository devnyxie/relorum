import { getCollection, type CollectionEntry } from "astro:content";

export type Doc = CollectionEntry<"docs">;

export const GITHUB_URL = "https://github.com/devnyxie/relorum";
export const EDIT_BASE = `${GITHUB_URL}/edit/main/site/src/content/docs/`;

const GROUPS = [
  { label: "Start here", ids: ["introduction", "install", "enable-banking", "first-steps"] },
  {
    label: "Running it",
    ids: ["configuration", "sign-in", "place-data", "updating", "backups", "https", "troubleshooting"],
  },
  { label: "Reference", ids: ["how-sync-works", "commands", "development"] },
];

export type NavGroup = { label: string; docs: Doc[] };

export const docHref = (id: string) => `/docs/${id}/`;

export async function navGroups(): Promise<NavGroup[]> {
  const byId = new Map((await getCollection("docs")).map((d) => [d.id, d]));
  return GROUPS.map((g) => ({
    label: g.label,
    docs: g.ids.map((id) => {
      const doc = byId.get(id);
      if (!doc) throw new Error(`Sidebar lists "${id}" but src/content/docs has no such page`);
      return doc;
    }),
  }));
}

export function neighbours(groups: NavGroup[], id: string) {
  const flat = groups.flatMap((g) => g.docs);
  const i = flat.findIndex((d) => d.id === id);
  return { prev: flat[i - 1] ?? null, next: flat[i + 1] ?? null };
}

export function groupOf(groups: NavGroup[], id: string) {
  return groups.findIndex((g) => g.docs.some((d) => d.id === id));
}
