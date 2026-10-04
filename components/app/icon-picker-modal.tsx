"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { getGenericIconCatalog, loadBrandCatalogSection, emojiIconKey, type IconCatalogItem } from "@/lib/icon-map";
import { SUGGESTED_EMOJI, loadFullEmojiCatalog, type EmojiCatalogItem } from "@/lib/emoji-catalog";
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

type Tab = "emoji" | "brands" | "basic";
const TABS: { key: Tab; label: string }[] = [
  { key: "emoji", label: "Emoji" },
  { key: "brands", label: "Brands & services" },
  { key: "basic", label: "Basic icons" },
];

// The one icon-selection modal for the whole app - items and goals both
// open this exact component with the exact same onSelect(IconSelection)
// contract, not two look-alike pickers. Three tabs: emoji (curated
// "Frequently used" row pinned above the full lazily-loaded Unicode set -
// see lib/emoji-catalog.ts), brand/service logos (lazy-loaded from the
// vendored set - lib/icon-map.ts's loadBrandCatalogSection, ~4,935
// entries), and basic icons (generic, ~1,994 lucide icons via
// getGenericIconCatalog). Search is scoped to whichever tab is active,
// not all three at once. The user's own uploaded library (lib/items-api.ts's
// listCustomIcons) shows on the brand/basic tabs, since it isn't a
// "brand" or "basic" concept either - equally available whether the
// caller is an item or a goal.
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
  const [tab, setTab] = useState<Tab>("emoji");
  const [query, setQuery] = useState("");
  const [customIcons, setCustomIcons] = useState<CustomIcon[]>([]);
  const [uploading, setUploading] = useState(false);
  const [brandSection, setBrandSection] = useState<{ section: string; items: IconCatalogItem[] } | null>(null);
  const [fullEmoji, setFullEmoji] = useState<{ section: string; items: EmojiCatalogItem[] }[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetched fresh every open, not cached across opens - cheap, small, and
  // stays in sync with an upload/delete made from a different item's
  // picker session earlier in the same visit. The brand catalog (~4,935
  // entries) and the full emoji set (~1,914 entries) are dynamically
  // imported here rather than bundled eagerly - each is module-cached
  // after its first load, so repeat opens are free.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setTab("emoji");
    listCustomIcons()
      .then(setCustomIcons)
      .catch(() => {
        // Object storage not configured yet (503) - "Your icons" just
        // stays empty rather than erroring the whole picker.
      });
    loadBrandCatalogSection().then(setBrandSection);
    loadFullEmojiCatalog().then(setFullEmoji);
  }, [open]);

  const q = normalizeForSearch(query);
  const filterEmojiSections = (sections: { section: string; items: EmojiCatalogItem[] }[]) =>
    q
      ? sections
          .map((section) => ({
            ...section,
            items: section.items.filter(
              (item) =>
                normalizeForSearch(item.label).includes(q) ||
                item.keywords.some((k) => normalizeForSearch(k).includes(q)),
            ),
          }))
          .filter((section) => section.items.length > 0)
      : sections;
  const filteredSuggestedEmoji = filterEmojiSections([
    { section: "Frequently used", items: SUGGESTED_EMOJI },
  ]);
  const filteredEmoji = filterEmojiSections(fullEmoji);

  const catalog = tab === "brands" ? (brandSection ? [brandSection] : []) : getGenericIconCatalog();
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
        <DialogBody className="h-125 max-md:h-[min(31.25rem,calc(100dvh-12rem))]">
          <div className="flex shrink-0 gap-1 rounded-lg border border-border p-1">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={cn(
                    "flex-1 rounded-md px-2.5 py-1.5 text-caption font-medium transition-colors",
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
              placeholder={tab === "emoji" ? "Search emoji…" : "Search icons…"}
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-footnote text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
            />
            {tab !== "emoji" && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="flex shrink-0 items-center gap-1.5 rounded-md border border-border px-3 py-2 text-caption font-medium text-muted-foreground transition-colors hover:bg-raised hover:text-foreground disabled:opacity-50"
              >
                {uploading ? (
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Upload
              </button>
            )}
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

          {tab === "emoji" ? (
            <div className="flex-1 overflow-y-auto">
              {[...filteredSuggestedEmoji, ...filteredEmoji].map((section) => (
                <div key={section.section} className="mb-3">
                  <h3 className="mb-1.5 text-caption2 font-medium uppercase tracking-wide text-faint">
                    {section.section}
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {section.items.map((item) => (
                      <button
                        key={item.emoji}
                        type="button"
                        title={item.label}
                        onClick={() => {
                          onSelect(IconSelection.emoji(item.emoji));
                          onClose();
                        }}
                        className={cn(
                          "flex h-10 w-10 items-center justify-center rounded-lg text-title3 transition-colors hover:bg-raised",
                          currentIconKey === emojiIconKey(item.emoji) && "bg-accent/15",
                        )}
                      >
                        {item.emoji}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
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
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
