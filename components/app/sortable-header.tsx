import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { defaultSortDir, type ExpensesFilterState, type SortField } from "@/lib/expenses-filters";

// Click-to-cycle sortable <th>, matching the app's existing taste for
// native/lightweight controls (see item-list.tsx's SortSelect) rather
// than a dropdown-with-menu-items - a spreadsheet-style header click is
// simpler and needs no extra @base-ui/react primitive.
export function SortableHeader({
  field,
  label,
  filters,
  onChange,
  align = "left",
}: {
  field: SortField;
  label: string;
  filters: ExpensesFilterState;
  onChange: (next: ExpensesFilterState) => void;
  align?: "left" | "right";
}) {
  const active = filters.sort === field;
  const dir = active ? filters.dir : defaultSortDir(field);

  function handleClick() {
    if (!active) {
      onChange({ ...filters, sort: field, dir: defaultSortDir(field) });
      return;
    }
    // asc -> desc -> back to the default (date, desc) - a third click
    // resets rather than trapping the user in whichever field they tried.
    if (dir === defaultSortDir(field)) {
      onChange({ ...filters, dir: dir === "asc" ? "desc" : "asc" });
    } else {
      onChange({ ...filters, sort: "date", dir: "desc" });
    }
  }

  return (
    <th
      scope="col"
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
      className={cn(
        "whitespace-nowrap border-b border-border py-1.5 text-caption2 font-medium uppercase tracking-wide text-faint",
        align === "right" ? "text-right" : "text-left",
      )}
    >
      <button
        type="button"
        onClick={handleClick}
        className={cn(
          "group/sort inline-flex items-center gap-1 transition-colors hover:text-foreground",
          align === "right" && "flex-row-reverse",
          active && "text-foreground",
        )}
      >
        {label}
        {active ? (
          dir === "asc" ? (
            <ChevronUp className="size-3" />
          ) : (
            <ChevronDown className="size-3" />
          )
        ) : (
          <ChevronDown className="size-3 opacity-0 group-hover/sort:opacity-60" />
        )}
      </button>
    </th>
  );
}
