import { type Item, occurrencesOn, TYPE_META, EVENT_LABELS } from "@/lib/domain";
import { cn } from "@/lib/utils";

// The row list of a single day's occurrences - shared by DayPopover
// (desktop, floating), and the mobile month/week views' inline agenda
// panel, instead of three copies of the same button/dot/label markup.
export function DayAgendaList({
  date,
  items,
  onSelectItem,
  emptyLabel = "Nothing due",
}: {
  date: Date;
  items: Item[];
  onSelectItem: (id: string) => void;
  emptyLabel?: string;
}) {
  const occ = occurrencesOn(items, date);

  if (occ.length === 0) {
    return <p className="py-3 text-center text-[12px] text-faint">{emptyLabel}</p>;
  }

  return (
    <ul className="flex flex-col gap-0.5">
      {occ.map((o, idx) => (
        <li key={`${o.item.id}-${idx}`}>
          <button
            type="button"
            onClick={() => onSelectItem(o.item.id)}
            className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-raised"
          >
            <span
              className={cn("h-1.5 w-1.5 shrink-0 rounded-full", TYPE_META[o.item.type].dotClass)}
            />
            <span className="flex-1 truncate text-[13px] text-foreground">
              {o.item.name}
              {o.count && <span className="text-faint"> ×{o.count}</span>}
            </span>
            <span className="shrink-0 text-[11px] text-muted-foreground">
              {o.kind === "predicted" ? "due" : EVENT_LABELS[o.event!.kind]}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
