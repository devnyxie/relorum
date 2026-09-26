"use client";

import { useState } from "react";
import { Drawer } from "vaul";
import { ListFilter } from "lucide-react";
import { type Item } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { CategoryFilterList } from "./category-filter-list";

// Phone-width-only entry point for the category filter list that otherwise
// only lives in the desktop sidebar (components/app/sidebar.tsx) - no
// desktop variant needed here since the sidebar already covers that width.
export function CategoryFilterSheet({
  items,
  filter,
  onFilter,
}: {
  items: Item[];
  filter: string | null;
  onFilter: (c: string | null) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Drawer.Root open={open} onOpenChange={setOpen} handleOnly>
      <Drawer.Trigger asChild>
        <button
          type="button"
          aria-label="Filter by category"
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-card hover:text-foreground",
            filter && "border-accent text-accent",
          )}
        >
          <ListFilter className="h-4 w-4" />
        </button>
      </Drawer.Trigger>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-(--z-overlay-backdrop) bg-black/40" />
        <Drawer.Content
          className="fixed inset-x-0 bottom-0 z-(--z-overlay-content) flex max-h-[70vh] flex-col overflow-hidden rounded-t-2xl border-t border-border bg-surface outline-none"
          aria-describedby={undefined}
        >
          <Drawer.Handle className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-border" />
          <Drawer.Title className="sr-only">Filter by category</Drawer.Title>
          <div className="overflow-y-auto p-4 pb-[calc(1rem+var(--safe-area-bottom))]">
            <CategoryFilterList
              items={items}
              filter={filter}
              onFilter={(c) => {
                onFilter(c);
                setOpen(false);
              }}
            />
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
