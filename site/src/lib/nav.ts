import { getCollection, type CollectionEntry } from "astro:content";

export type Doc = CollectionEntry<"docs">;

export const GITHUB_URL = "https://github.com/devnyxie/relorum";
export const EDIT_BASE = `${GITHUB_URL}/edit/main/site/src/content/docs/`;

const GROUPS = [
  { label: "Start here", ids: ["introduction", "install", "https", "first-steps"] },
  {
    label: "Running it",
    ids: ["updating", "backups", "configuration", "sign-in", "place-data", "troubleshooting"],
  },
  { label: "Reference", ids: ["how-sync-works", "commands", "development"] },
];

export type NavGroup = { label: string; docs: Doc[] };

// The introduction is the site's front page.
export const docHref = (id: string) => (id === "introduction" ? "/" : `/docs/${id}/`);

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
