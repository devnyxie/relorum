"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { getIconCatalog } from "@/lib/icon-map";
import {
  listCustomIcons,
  uploadCustomIcon,
  deleteCustomIcon,
  type CustomIcon,
} from "@/lib/items-api";
import { IconSelection, type IconSelection as IconSelectionType } from "@/lib/icon-selection";
import { normalizeForSearch } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose, DialogBody } from "@/components/ui/dialog";
import { IconPickerGrid } from "./icon-picker-grid";

// The searchable icon-picker modal - built-in catalog (grouped by the
// app's own item categories, see lib/icon-map.ts's getIconCatalog) plus
// the user's own uploaded library (lib/items-api.ts's listCustomIcons).
// Uses the shared Dialog wrapper (components/ui/dialog.tsx) and its
// base-ui-driven fade/scale transition, same as every other app dialog -
// no motion/framer-motion, which this app's component layer deliberately
// avoids. "Use automatic icon" and "Upload" are a labeled toolbar row
// here, not entries inside IconPickerGrid's icon grid - they're actions,
// not icons to browse.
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
  const [query, setQuery] = useState("");
  const [customIcons, setCustomIcons] = useState<CustomIcon[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetched fresh every open, not cached across opens - cheap, small, and
  // stays in sync with an upload/delete made from a different item's
  // picker session earlier in the same visit.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    listCustomIcons()
      .then(setCustomIcons)
      .catch(() => {
        // Object storage not configured yet (503) - "Your icons" just
        // stays empty rather than erroring the whole picker.
      });
  }, [open]);

  const catalog = getIconCatalog();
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
          <div className="flex shrink-0 gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search icons…"
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                onSelect(IconSelection.auto());
                onClose();
              }}
              className="flex shrink-0 items-center gap-1.5 rounded-md border border-border px-3 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-raised hover:text-foreground"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Auto
            </button>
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
