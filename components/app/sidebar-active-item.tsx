import { type Item } from "@/lib/domain";
import { ItemIcon } from "./item-icon";

// Sits directly under the "Tracked" nav row when an item's own detail page is
// open, with a tree connector showing it's nested under Items rather than a
// sibling destination. Not a Link - the detail page is already open, so
// there's nowhere else for it to navigate to.
export function SidebarActiveItem({
  item,
}: {
  item: Pick<Item, "name" | "category" | "type">;
}) {
  return (
    <div className="relative pl-6.75">
      <span
        aria-hidden
        className="absolute left-4.25 top-0 h-3.75 w-2.5 rounded-bl-md border-b border-l border-border"
      />
      <div className="flex items-center gap-2 rounded-md bg-card py-1.5 pl-1 pr-2.5">
        <ItemIcon item={item} size="sm" />
        <span className="truncate text-sm text-foreground">{item.name}</span>
      </div>
    </div>
  );
}
