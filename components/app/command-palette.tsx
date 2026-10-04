"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@base-ui/react/dialog";
import { Home, Boxes, CalendarDays, Settings, Plus, Search } from "lucide-react";
import type { Item } from "@/lib/domain";
import { ItemIcon } from "./item-icon";
import { cn, normalizeForSearch } from "@/lib/utils";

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
  { label: "Items", href: "/items", icon: Boxes },
  { label: "Calendar", href: "/calendar", icon: CalendarDays },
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
      .filter((i) => normalizeForSearch(i.name).includes(q) || normalizeForSearch(i.category).includes(q))
      .slice(0, 6);
  }, [items, query]);

  const matchedDestinations = useMemo(() => {
    const q = normalizeForSearch(query);
    return DESTINATIONS.filter((d) => normalizeForSearch(d.label).includes(q));
  }, [query]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {/* pointer-events-auto on both: overrides the "none" Vaul's drawer
          sets on body while open (see dialog.tsx's identical comment) -
          the palette is reachable (sidebar button, keyboard shortcut)
          even while the item detail sheet is open. */}
      <Dialog.Portal>
        <Dialog.Backdrop className="pointer-events-auto fixed inset-0 z-(--z-overlay-content) bg-background/70 backdrop-blur-sm" />
        <Dialog.Popup className="pointer-events-auto fixed left-1/2 top-[18vh] z-(--z-overlay-content) w-full max-w-lg -translate-x-1/2 rounded-xl border border-border bg-popover shadow-[var(--shadow-elevated)] duration-150 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95">
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <Search className="h-4 w-4 text-faint" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search items, jump to a section…"
              className="w-full bg-transparent text-callout text-foreground placeholder:text-faint focus:outline-none"
            />
          </div>

          <div className="max-h-80 overflow-auto p-2">
            {!query.trim() && (
              <>
                <PaletteSection label="Go to">
                  {DESTINATIONS.map((d) => (
                    <PaletteRow
                      key={d.href}
                      icon={<d.icon className="h-4 w-4" />}
                      label={d.label}
                      onClick={() => {
                        onOpenChange(false);
                        router.push(d.href);
                      }}
                    />
                  ))}
                </PaletteSection>
                <PaletteSection label="Actions">
                  <PaletteRow
                    icon={<Plus className="h-4 w-4" />}
                    label="Add item"
                    onClick={() => {
                      onOpenChange(false);
                      onAdd();
                    }}
                  />
                </PaletteSection>
              </>
            )}

            {query.trim() && (
              <>
                {matchedDestinations.length > 0 && (
                  <PaletteSection label="Go to">
                    {matchedDestinations.map((d) => (
                      <PaletteRow
                        key={d.href}
                        icon={<d.icon className="h-4 w-4" />}
                        label={d.label}
                        onClick={() => {
                          onOpenChange(false);
                          router.push(d.href);
                        }}
                      />
                    ))}
                  </PaletteSection>
                )}
                <PaletteSection label="Items">
                  {matchedItems.length === 0 ? (
                    <p className="px-2.5 py-3 text-caption text-faint">No matching items</p>
                  ) : (
                    matchedItems.map((item) => (
                      <PaletteRow
                        key={item.id}
                        icon={<ItemIcon item={item} size="sm" />}
                        label={item.name}
                        sublabel={item.category}
                        onClick={() => {
                          onOpenChange(false);
                          onSelectItem(item.id);
                        }}
                      />
                    ))
                  )}
                </PaletteSection>
              </>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PaletteSection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-1">
      <h3 className="px-2.5 pb-1 pt-2 text-caption2 font-medium uppercase tracking-widest text-faint">
        {label}
      </h3>
      <div className="flex flex-col gap-0.5">{children}</div>
    </div>
  );
}

function PaletteRow({
  icon,
  label,
  sublabel,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  sublabel?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-raised",
      )}
    >
      <span className="flex h-6 w-6 shrink-0 items-center justify-center text-muted-foreground [&>span]:h-6 [&>span]:w-6">
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 items-baseline gap-2">
        <span className="truncate text-footnote text-foreground">{label}</span>
        {sublabel && <span className="shrink-0 text-caption2 text-faint">{sublabel}</span>}
      </span>
    </button>
  );
}
