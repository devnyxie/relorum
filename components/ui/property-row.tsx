import type { LucideIcon } from "lucide-react";

// One row of a drawer's property list: icon + label in a fixed column, the
// value (usually an editable field) left-aligned beside it. Shared by the item
// and goal drawers so both read the same way.
export function PropertyRow({
  label,
  icon: Icon,
  children,
}: {
  label: string;
  icon?: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-12 items-start gap-3 py-2 text-callout md:gap-4">
      <span className="flex h-9 w-28 shrink-0 items-center gap-2 text-muted-foreground md:w-32">
        {Icon && <Icon className="size-4 shrink-0" aria-hidden />}
        {label}
      </span>
      <div className="flex min-h-9 min-w-0 flex-1 flex-wrap items-center gap-x-2 text-foreground">{children}</div>
    </div>
  );
}
