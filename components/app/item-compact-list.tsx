import { type Item, dueStatus } from "@/lib/domain";
import { ItemRow } from "./item-list";

const SOON_WINDOW_DAYS = 7;

const GROUPS = [
  { key: "overdue", label: "Overdue", has: (days: number) => days < 0 },
  { key: "soon", label: "Next 7 days", has: (days: number) => days >= 0 && days <= SOON_WINDOW_DAYS },
  { key: "later", label: "Later", has: (days: number) => days > SOON_WINDOW_DAYS },
] as const;

function groupByDue(items: Item[]): { key: string; label?: string; items: Item[] }[] {
  return GROUPS.map((g) => ({
    key: g.key,
    label: g.label,
    items: items.filter((item) => g.has(dueStatus(item).days)),
  })).filter((g) => g.items.length > 0);
}

// One row per item in an inset group, most urgent first. Groups
// only make sense while the list is ordered by due date.
export function ItemCompactList({
  items,
  currency,
  selectedId,
  grouped,
}: {
  items: Item[];
  currency: string;
  selectedId?: string | null;
  grouped: boolean;
}) {
  const groups = grouped ? groupByDue(items) : [{ key: "all", items }];

  return (
    <div className="flex flex-col gap-6">
      {groups.map((group) => (
        <section key={group.key} className="flex flex-col gap-2">
          {group.label && (
            <h2 className="px-1 text-caption2 font-medium uppercase tracking-widest text-faint">{group.label}</h2>
          )}
          <ul className="overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
            {group.items.map((item) => (
              <ItemRow key={item.id} item={item} currency={currency} selected={item.id === selectedId} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
