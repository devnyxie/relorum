"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { getGenericIconCatalog, loadBrandCatalogSection, type IconCatalogItem } from "@/lib/icon-map";
import {
  listCustomIcons,
  uploadCustomIcon,
  deleteCustomIcon,
  type CustomIcon,
} from "@/lib/items-api";
import { IconSelection, type IconSelection as IconSelectionType } from "@/lib/icon-selection";
import { cn, normalizeForSearch } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose, DialogBody } from "@/components/ui/dialog";
import { IconPickerGrid } from "./icon-picker-grid";

type Tab = "brands" | "basic";
const TABS: { key: Tab; label: string }[] = [
  { key: "brands", label: "Brands & services" },
  { key: "basic", label: "Basic icons" },
];

// The searchable icon-picker modal - two tabs: brand/service logos
// (lazy-loaded from the vendored set, see lib/icon-map.ts's
// loadBrandCatalogSection - ~4,935 entries) and basic icons (generic,
// grouped by the app's own item categories - getGenericIconCatalog).
// Search is scoped to whichever tab is active, not both at once. The
// user's own uploaded library (lib/items-api.ts's listCustomIcons) shows
// on both tabs, since it isn't a "brand" or "basic" concept.
// Uses the shared Dialog wrapper (components/ui/dialog.tsx) and its
// base-ui-driven fade/scale transition, same as every other app dialog -
// no motion/framer-motion, which this app's component layer deliberately
// avoids. "Upload" is a labeled toolbar action, not an entry inside
// IconPickerGrid's icon grid.
export function IconPickerModal({
  open,
  onClose,
  onSelect,
  currentIconKey,
  currentCustomIconId,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (selection: IconSelectionType) => void;
  currentIconKey?: string;
  currentCustomIconId?: string;
}) {
  const [tab, setTab] = useState<Tab>("brands");
  const [query, setQuery] = useState("");
  const [customIcons, setCustomIcons] = useState<CustomIcon[]>([]);
  const [uploading, setUploading] = useState(false);
  const [brandSection, setBrandSection] = useState<{ section: string; items: IconCatalogItem[] } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetched fresh every open, not cached across opens - cheap, small, and
  // stays in sync with an upload/delete made from a different item's
  // picker session earlier in the same visit. The brand catalog (~4,935
  // entries) is dynamically imported here rather than bundled eagerly -
  // module-cached after the first open, so repeat opens are free.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setTab("brands");
    listCustomIcons()
      .then(setCustomIcons)
      .catch(() => {
        // Object storage not configured yet (503) - "Your icons" just
        // stays empty rather than erroring the whole picker.
      });
    loadBrandCatalogSection().then(setBrandSection);
  }, [open]);

  const catalog = tab === "brands" ? (brandSection ? [brandSection] : []) : getGenericIconCatalog();
  const q = normalizeForSearch(query);
  const filteredCatalog = q
    ? catalog
        .map((section) => ({
          ...section,
          items: section.items.filter(
            (item) =>
              normalizeForSearch(item.label).includes(q) ||
              item.keywords.some((k) => normalizeForSearch(k).includes(q)),
          ),
        }))
        .filter((section) => section.items.length > 0)
    : catalog;

  async function handleUpload(file: File) {
    setUploading(true);
    try {
      const created = await uploadCustomIcon(file);
      setCustomIcons((prev) => [created, ...prev]);
      onSelect(IconSelection.custom(created.id));
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't upload icon");
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteCustom(id: string) {
    try {
      await deleteCustomIcon(id);
      setCustomIcons((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't delete icon");
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>Choose an icon</DialogTitle>
          <DialogClose>
            <X className="h-4 w-4" />
          </DialogClose>
        </DialogHeader>
        <DialogBody className="h-125">
          <div className="flex shrink-0 gap-1 rounded-lg border border-border p-1">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={cn(
                  "flex-1 rounded-md px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                  tab === t.key
                    ? "bg-accent/15 text-accent"
                    : "text-muted-foreground hover:bg-raised hover:text-foreground",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex shrink-0 gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search icons…"
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="flex shrink-0 items-center gap-1.5 rounded-md border border-border px-3 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-raised hover:text-foreground disabled:opacity-50"
            >
              {uploading ? (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-accent border-t-transparent" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              Upload
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleUpload(file);
                e.target.value = "";
              }}
            />
          </div>
          <IconPickerGrid
            sections={filteredCatalog}
            customIcons={customIcons}
            currentIconKey={currentIconKey}
            currentCustomIconId={currentCustomIconId}
            onSelectCatalog={(key) => {
              onSelect(IconSelection.catalog(key));
              onClose();
            }}
            onSelectCustom={(id) => {
              onSelect(IconSelection.custom(id));
              onClose();
            }}
            onDeleteCustom={handleDeleteCustom}
          />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
