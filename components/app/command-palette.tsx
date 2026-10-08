"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@base-ui/react/dialog";
import { Home, Radar, CalendarDays, Receipt, Settings, Plus } from "lucide-react";
import type { Item } from "@/lib/domain";
import { ItemIcon } from "./item-icon";
import { normalizeForSearch } from "@/lib/utils";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

/** Owns the open/closed state and the global ⌘K / Ctrl+K listener. */
export function useCommandPalette() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return { open, setOpen };
}

const DESTINATIONS = [
  { label: "Home", href: "/", icon: Home },
  { label: "Tracked", href: "/tracked", icon: Radar },
  { label: "Calendar", href: "/calendar", icon: CalendarDays },
  { label: "Expenses", href: "/expenses", icon: Receipt },
  { label: "Settings", href: "/settings", icon: Settings },
];

export function CommandPalette({
  items,
  open,
  onOpenChange,
  onSelectItem,
  onAdd,
}: {
  items: Item[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectItem: (id: string) => void;
  onAdd: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const matchedItems = useMemo(() => {
    if (!query.trim()) return [];
    const q = normalizeForSearch(query);
    return items
      .filter((i) => normalizeForSearch(i.name).includes(q) || i.tags.some((t) => normalizeForSearch(t.name).includes(q)))
      .slice(0, 6);
  }, [items, query]);

  const matchedDestinations = useMemo(() => {
    const q = normalizeForSearch(query);
    return DESTINATIONS.filter((d) => normalizeForSearch(d.label).includes(q));
  }, [query]);

  function go(href: string) {
    onOpenChange(false);
    router.push(href);
  }

  const showDestinations = matchedDestinations.length > 0;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {/* pointer-events-auto on both: overrides the "none" Vaul's drawer
          sets on body while open (see dialog.tsx's identical comment) -
          the palette is reachable (sidebar button, keyboard shortcut)
          even while the item detail sheet is open. */}
      <Dialog.Portal>
        <Dialog.Backdrop className="pointer-events-auto fixed inset-0 z-(--z-overlay-content) bg-background/70 backdrop-blur-sm transition-opacity duration-150 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0" />
        <Dialog.Popup className="pointer-events-auto fixed left-1/2 top-[18dvh] z-(--z-overlay-content) w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 rounded-xl border border-border bg-popover shadow-[var(--shadow-elevated)] transition-[opacity,scale] duration-150 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0">
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>
          {/* shouldFilter off: matching is ours (diacritic-insensitive, item
              name or category), cmdk only supplies the keyboard model -
              arrow keys, Enter, active-row state. */}
          <Command shouldFilter={false} loop>
            <CommandInput
              autoFocus
              value={query}
              onValueChange={setQuery}
              placeholder="Search items, jump to a section…"
            />
            <CommandList className="max-h-80 p-1">
              {!query.trim() ? (
                <>
                  <CommandGroup heading="Go to">
                    {DESTINATIONS.map((d) => (
                      <CommandItem key={d.href} value={d.href} onSelect={() => go(d.href)}>
                        <d.icon className="h-4 w-4" />
                        <span>{d.label}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                  <CommandGroup heading="Actions">
                    <CommandItem
                      value="add-item"
                      onSelect={() => {
                        onOpenChange(false);
                        onAdd();
                      }}
                    >
                      <Plus className="h-4 w-4" />
                      <span>Add item</span>
                    </CommandItem>
                  </CommandGroup>
                </>
              ) : (
                <>
                  {showDestinations && (
                    <CommandGroup heading="Go to">
                      {matchedDestinations.map((d) => (
                        <CommandItem key={d.href} value={d.href} onSelect={() => go(d.href)}>
                          <d.icon className="h-4 w-4" />
                          <span>{d.label}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  )}
                  <CommandGroup heading="Items">
                    {matchedItems.length === 0 ? (
                      <p className="px-2.5 py-3 text-caption text-muted-foreground">No matching items</p>
                    ) : (
                      matchedItems.map((item) => (
                        <CommandItem
                          key={item.id}
                          value={item.id}
                          onSelect={() => {
                            onOpenChange(false);
                            onSelectItem(item.id);
                          }}
                        >
                          <ItemIcon item={item} size="sm" />
                          <span className="truncate">{item.name}</span>
                          {item.tags.length > 0 && (
                            <span className="ml-auto shrink-0 truncate text-caption2 text-muted-foreground">{item.tags.map((t) => t.name).join(", ")}</span>
                          )}
                        </CommandItem>
                      ))
                    )}
                  </CommandGroup>
                </>
              )}
            </CommandList>
          </Command>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
