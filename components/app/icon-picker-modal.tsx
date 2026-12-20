"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, Search, X } from "lucide-react";
import { getGenericIconCatalog, loadBrandCatalogSection, emojiIconKey, suggestedIconsFor, type IconCatalogItem } from "@/lib/icon-map";
import { SUGGESTED_EMOJI, loadFullEmojiCatalog, type EmojiCatalogItem } from "@/lib/emoji-catalog";
import { IconSelection, type IconSelection as IconSelectionType } from "@/lib/icon-selection";
import { CUSTOM_ICON_ACCEPT, useCustomIcons } from "@/lib/use-custom-icons";
import { normalizeForSearch } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose, DialogBody } from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { IconPickerGrid, type PickerCell, type PickerSection } from "./icon-picker-grid";

type Filter = "all" | "yours" | "emoji" | "brands" | "icons";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "yours", label: "Yours" },
  { value: "emoji", label: "Emoji" },
  { value: "brands", label: "Brands" },
  { value: "icons", label: "Icons" },
];
const SUGGESTION_LIMIT = { named: 6, emoji: 4, icons: 4 };

type Section<T> = { section: string; items: T[] };

function matches(item: { label: string; keywords: string[] }, q: string) {
  return normalizeForSearch(item.label).includes(q) || item.keywords.some((k) => normalizeForSearch(k).includes(q));
}

// Icons that fit what's being named: the brand or object its name points
// to (what the automatic icon picks from), then emoji and icons sharing
// one of its words.
function suggestionsFor(name: string, emoji: Section<EmojiCatalogItem>[], icons: IconCatalogItem[]): PickerCell[] {
  const words = normalizeForSearch(name.trim()).split(/\s+/).filter((w) => w.length >= 3);
  if (!words.length) return [];
  const byWord = <T extends { label: string; keywords: string[] }>(list: T[]) => list.filter((item) => words.some((w) => matches(item, w)));
  const cells: PickerCell[] = [
    ...suggestedIconsFor(name).slice(0, SUGGESTION_LIMIT.named).map((item): PickerCell => ({ kind: "catalog", item })),
    ...byWord(emoji.flatMap((s) => s.items)).slice(0, SUGGESTION_LIMIT.emoji).map((item): PickerCell => ({ kind: "emoji", item })),
    ...byWord(icons).slice(0, SUGGESTION_LIMIT.icons).map((item): PickerCell => ({ kind: "catalog", item })),
  ];
  const seen = new Set<string>();
  return cells.filter((cell) => {
    const key = cell.kind === "emoji" ? cell.item.emoji : cell.kind === "catalog" ? cell.item.key : "";
    return !seen.has(key) && (seen.add(key), true);
  });
}

// The one icon picker for items and wishes. One search over everything,
// results in sections: suggestions for the name, your own uploads (upload
// here too; manage them in Settings), emoji, brands and icons. The filter
// narrows to one kind; searching hides empty sections.
export function IconPickerModal({
  open,
  onClose,
  onSelect,
  name = "",
  currentIconKey,
  currentCustomIconId,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (selection: IconSelectionType) => void;
  // What the icon is for, to suggest fitting ones.
  name?: string;
  currentIconKey?: string;
  currentCustomIconId?: string;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [brands, setBrands] = useState<IconCatalogItem[]>([]);
  const [emoji, setEmoji] = useState<Section<EmojiCatalogItem>[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const custom = useCustomIcons({ active: open });
  const icons = useMemo(() => getGenericIconCatalog()[0].items, []);

  // Both catalogs are dynamically imported and module-cached after the first open.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setFilter("all");
    loadBrandCatalogSection().then((s) => setBrands(s.items));
    loadFullEmojiCatalog().then(setEmoji);
  }, [open]);

  const pick = (selection: IconSelectionType) => {
    onSelect(selection);
    onClose();
  };

  const q = normalizeForSearch(query.trim());
  const sections = useMemo((): PickerSection[] => {
    const show = (f: Filter) => filter === "all" || filter === f;
    const out: PickerSection[] = [];
    if (filter === "all" && !q) out.push({ label: "Suggested", cells: suggestionsFor(name, emoji, icons) });
    // Uploads have no names to search by, so a search leaves them out.
    if (show("yours") && !q) {
      out.push({
        label: "Your icons",
        cells: [{ kind: "upload", busy: custom.uploading }, ...custom.icons.map((icon): PickerCell => ({ kind: "custom", icon }))],
      });
    }
    if (show("emoji")) {
      const groups = q || filter === "emoji" ? [{ section: "Frequently used", items: SUGGESTED_EMOJI }, ...emoji] : [{ section: "Emoji", items: SUGGESTED_EMOJI }];
      for (const g of groups) {
        const items = q ? g.items.filter((item) => matches(item, q)) : g.items;
        out.push({ label: g.section, cells: items.map((item) => ({ kind: "emoji", item })) });
      }
    }
    if (show("brands")) out.push({ label: "Brands", cells: (q ? brands.filter((b) => matches(b, q)) : brands).map((item) => ({ kind: "catalog", item })) });
    if (show("icons")) out.push({ label: "Icons", cells: (q ? icons.filter((i) => matches(i, q)) : icons).map((item) => ({ kind: "catalog", item })) });
    return out.filter((s) => s.cells.length);
  }, [filter, q, name, brands, emoji, icons, custom.icons, custom.uploading]);

  const isCurrent = (cell: PickerCell) =>
    (cell.kind === "catalog" && cell.item.key === currentIconKey) ||
    (cell.kind === "emoji" && emojiIconKey(cell.item.emoji) === currentIconKey) ||
    (cell.kind === "custom" && cell.icon.id === currentCustomIconId);

  const activate = (cell: PickerCell) => {
    if (cell.kind === "upload") fileInputRef.current?.click();
    else if (cell.kind === "custom") pick(IconSelection.custom(cell.icon.id));
    else if (cell.kind === "emoji") pick(IconSelection.emoji(cell.item.emoji));
    else pick(IconSelection.catalog(cell.item.key));
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>Choose an icon</DialogTitle>
          <DialogClose>
            <X className="size-4" />
          </DialogClose>
        </DialogHeader>
        <DialogBody className="h-125 gap-3 max-md:h-[min(34rem,calc(100dvh-10rem))]">
          <InputGroup className="shrink-0">
            <InputGroupAddon>
              <Search className="size-4" aria-hidden />
            </InputGroupAddon>
            <InputGroupInput value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search icons" placeholder="Search emoji, brands and icons" />
          </InputGroup>
          <div className="shrink-0">
            <SegmentedControl value={filter} options={FILTERS} onChange={setFilter} ariaLabel="Show" />
          </div>
          {sections.length ? (
            <IconPickerGrid sections={sections} isCurrent={isCurrent} onActivate={activate} />
          ) : (
            <Empty className="flex-1">
              <EmptyHeader>
                <EmptyTitle>No icons match &ldquo;{query.trim()}&rdquo;</EmptyTitle>
                <EmptyDescription>Try a shorter word, or upload your own image.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          {(currentIconKey || currentCustomIconId) && (
            <Button variant="ghost" size="sm" className="shrink-0 self-start text-muted-foreground" onClick={() => pick(IconSelection.auto())}>
              <RotateCcw className="size-3.5" aria-hidden />
              Use automatic icon
            </Button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept={CUSTOM_ICON_ACCEPT}
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              const created = file ? await custom.upload(file) : null;
              if (created) pick(IconSelection.custom(created.id));
            }}
          />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
