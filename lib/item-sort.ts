import { fromISO, scheduleDate, inPrimary, type Item } from "./domain";

// One definition of how the Tracked page orders items, shared by the list's
// sort menu and the table's column headers - and kept in the URL.
export type ItemSortId = "predicted" | "name" | "type" | "price" | "lastLogged" | "added";

export interface ItemSort {
  id: ItemSortId;
  desc: boolean;
}

export const DEFAULT_ITEM_SORT: ItemSort = { id: "predicted", desc: false };

type Ranked = { item: Item; index: number };

// Ascending comparators. Missing values sort last in either direction, so
// they're handled outside the direction flip.
const VALUE: Record<ItemSortId, (r: Ranked) => number | string | null> = {
  predicted: (r) => {
    const date = scheduleDate(r.item);
    return date === null ? null : fromISO(date).getTime();
  },
  name: (r) => r.item.name.toLocaleLowerCase(),
  type: (r) => r.item.type,
  price: (r) => (r.item.price == null ? null : (inPrimary(r.item, r.item.price) ?? null)),
  lastLogged: (r) => (r.item.history.length > 0 ? fromISO(r.item.lastLogged).getTime() : null),
  // The API lists items oldest first.
  added: (r) => r.index,
};

export function sortItems(items: Item[], sort: ItemSort): Item[] {
  const value = VALUE[sort.id];
  const dir = sort.desc ? -1 : 1;
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      if (va === null || vb === null) {
        if (va !== vb) return va === null ? 1 : -1;
      } else if (va !== vb) {
        const cmp = typeof va === "string" ? va.localeCompare(vb as string) : va - (vb as number);
        return cmp * dir;
      }
      return a.item.name.localeCompare(b.item.name);
    })
    .map((r) => r.item);
}

const IDS = Object.keys(VALUE) as ItemSortId[];

export function parseItemSort(param: string | null): ItemSort {
  const [id, dir] = (param ?? "").split(".");
  return IDS.includes(id as ItemSortId) ? { id: id as ItemSortId, desc: dir === "desc" } : DEFAULT_ITEM_SORT;
}

export function serializeItemSort(sort: ItemSort): string {
  return `${sort.id}.${sort.desc ? "desc" : "asc"}`;
}
